package main

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"sync"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

type service struct {
	catalog
	destinations
	apiKey, workerKey, workerURL string
	actions                      sync.Mutex
	client                       *http.Client
}

func required(name string) string {
	v := os.Getenv(name)
	if v == "" {
		log.Fatal("Missing ", name)
	}
	return v
}

func main() {
	addr := os.Getenv("FAUNUS_LISTEN")
	if addr == "" {
		addr = "127.0.0.1:8439"
	}
	d := newDestinations(required("FAUNUS_DENY_IPS"))
	var handler http.Handler
	if len(os.Args) == 2 && os.Args[1] == "egress" {
		handler = d.proxy()
	} else {
		ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cancel()
		cfg, err := pgxpool.ParseConfig(required("DATABASE_URL"))
		if err != nil {
			log.Fatal("Invalid database configuration")
		}
		cfg.MaxConns = 5
		db, err := pgxpool.NewWithConfig(ctx, cfg)
		if err != nil {
			log.Fatal("Could not initialize database pool")
		}
		defer db.Close()
		if _, err = db.Exec(ctx, schema); err != nil {
			log.Fatal("Workspace schema: ", err)
		}
		root := required("FAUNUS_HOME")
		if err = os.MkdirAll(root, 0700); err != nil {
			log.Fatal(err)
		}
		handler = &service{
			catalog: catalog{db, root}, destinations: d, apiKey: required("FAUNUS_API_KEY"),
			workerKey: required("FAUNUS_WORKER_KEY"), workerURL: required("FAUNUS_WORKER_URL"),
			client: &http.Client{Timeout: 55 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error {
				return http.ErrUseLastResponse
			}},
		}
	}
	server := &http.Server{Addr: addr, Handler: handler, ReadHeaderTimeout: 8 * time.Second, ReadTimeout: 40 * time.Second,
		WriteTimeout: 65 * time.Second, IdleTimeout: 65 * time.Second, MaxHeaderBytes: 32 << 10}
	log.Print("Listening on ", addr)
	log.Fatal(server.ListenAndServe())
}

func respond(w http.ResponseWriter, code int, data any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(data)
}

func problem(w http.ResponseWriter, code int, message string) {
	respond(w, code, map[string]string{"error": message})
}

var userID = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,128}$`)

func (s *service) verified(r *http.Request, body []byte) string {
	user, ts := r.Header.Get("X-User"), r.Header.Get("X-Time")
	issued, err := strconv.ParseInt(ts, 10, 64)
	now := time.Now().Unix()
	if !userID.MatchString(user) || err != nil || issued < now-30 || issued > now+5 {
		return ""
	}
	signature, err := hex.DecodeString(r.Header.Get("X-Signature"))
	if err != nil {
		return ""
	}
	mac := hmac.New(sha256.New, []byte(s.apiKey))
	fmt.Fprintf(mac, "%s\n%s\n%s\n%s\n%x", r.Method, r.URL.RequestURI(), user, ts, sha256.Sum256(body))
	if !hmac.Equal(mac.Sum(nil), signature) {
		return ""
	}
	return user
}

func (s *service) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	path := r.URL.Path
	limit := int64(16384)
	if path == "/api/import" {
		limit = 32 << 20
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, limit))
	if err != nil {
		problem(w, 413, "Request too large.")
		return
	}
	user := s.verified(r, body)
	if user == "" {
		problem(w, 401, "Authentication required.")
		return
	}
	workspace, err := s.workspace(r.Context(), user)
	if err != nil {
		problem(w, 503, "Could not open this workspace.")
		return
	}
	if r.Method == "GET" {
		switch path {
		case "/api/maps":
			maps, err := s.list(r.Context(), workspace)
			if err != nil {
				problem(w, 500, "Could not load saved runs.")
				return
			}
			respond(w, 200, maps)
			return
		case "/api/planner", "/api/source", "/api/job":
			s.forward(w, r, workspace, body)
			return
		}
		if match := fileRoute.FindStringSubmatch(path); match != nil {
			name, kind := match[2], "image/jpeg"
			if name == "" {
				name, kind = "map.json", "application/json"
			}
			file, err := os.Open(filepath.Join(s.root, workspace, match[1], name))
			if err != nil {
				problem(w, 404, "Capture not found.")
				return
			}
			defer file.Close()
			w.Header().Set("Content-Type", kind)
			io.Copy(w, file)
			return
		}
	}
	if r.Method != "POST" {
		problem(w, 404, "Not found.")
		return
	}
	if !json.Valid(body) {
		problem(w, 400, "Expected JSON.")
		return
	}
	switch path {
	case "/api/terms", "/api/answer", "/api/suggest", "/api/stop", "/api/pause":
		s.forward(w, r, workspace, body)
		return
	case "/api/scan", "/api/resume", "/api/replay", "/api/remove", "/api/import":
	default:
		problem(w, 404, "Not found.")
		return
	}
	if path == "/api/scan" {
		var input struct {
			URL string `json:"url"`
		}
		if json.Unmarshal(body, &input) != nil || s.validate(r.Context(), input.URL) != nil {
			problem(w, 400, "Enter a reachable public website on HTTP or HTTPS. Scan private addresses locally.")
			return
		}
	}
	// Serialize job admission and file mutations, never the duration of a browser run.
	s.actions.Lock()
	defer s.actions.Unlock()
	if path == "/api/import" {
		id, err := s.importRun(workspace, body)
		if errors.Is(err, fs.ErrExist) {
			problem(w, 409, "This run is already in your workspace.")
			return
		}
		if errors.Is(err, errArchive) {
			problem(w, 400, "Choose a valid map export with JPEG screenshots.")
			return
		}
		if errors.Is(err, errQuota) || errors.Is(err, errDisk) {
			storageProblem(w, err)
			return
		}
		if err != nil {
			problem(w, 500, "The run could not be saved.")
			return
		}
		s.reconcile(workspace)
		respond(w, 201, map[string]string{"id": id})
		return
	}
	if path == "/api/scan" || path == "/api/resume" {
		if err := s.capacity(workspace, 32<<20, path == "/api/scan"); err != nil {
			storageProblem(w, err)
			return
		}
	}
	s.forward(w, r, workspace, body)
}

func storageProblem(w http.ResponseWriter, err error) {
	if errors.Is(err, errQuota) {
		problem(w, 409, "Your workspace is full. Delete an older run first.")
		return
	}
	problem(w, 503, "Storage is temporarily unavailable. Try again later.")
}

func (s *service) reconcile(workspace string) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if _, err := s.list(ctx, workspace); err != nil {
		log.Print("Could not update the catalog. Will retry when the workspace opens.")
	}
}

func (s *service) forward(w http.ResponseWriter, r *http.Request, workspace string, body []byte) {
	req, err := http.NewRequestWithContext(r.Context(), r.Method, s.workerURL+r.URL.RequestURI(), bytes.NewReader(body))
	if err != nil {
		problem(w, 500, "Invalid worker request.")
		return
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+s.workerKey)
	req.Header.Set("X-Workspace", workspace)
	res, err := s.client.Do(req)
	if err != nil {
		problem(w, 503, "Browser service unavailable. Please try again.")
		return
	}
	defer res.Body.Close()
	if res.StatusCode == 200 && r.URL.Path == "/api/remove" {
		s.reconcile(workspace)
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(res.StatusCode)
	io.Copy(w, res.Body)
}
