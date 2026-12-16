package main

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"image/jpeg"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const schema = `
CREATE TABLE IF NOT EXISTS workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text UNIQUE NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS runs (
  workspace_id uuid NOT NULL REFERENCES workspaces(id),
  id text NOT NULL,
  project_id text NOT NULL,
  created_at timestamptz NOT NULL,
  revision bigint NOT NULL,
  summary jsonb NOT NULL,
  captures jsonb NOT NULL,
  PRIMARY KEY (workspace_id, id)
);
CREATE INDEX IF NOT EXISTS runs_by_project ON runs (workspace_id, project_id, created_at DESC);
`

var (
	runID      = regexp.MustCompile(`^[a-f0-9]{8}-[a-f0-9]{3}$`)
	fileRoute  = regexp.MustCompile(`^/api/maps/([a-f0-9]{8}-[a-f0-9]{3})(?:/(s[1-9][0-9]{0,5}\.jpg))?$`)
	errArchive = errors.New("invalid map archive")
	errQuota   = errors.New("workspace full")
	errDisk    = errors.New("low disk space")
)

type catalog struct {
	db   *pgxpool.Pool
	root string
}

type summary struct {
	ID            string    `json:"id"`
	Project       string    `json:"project"`
	Name          string    `json:"name"`
	URL           string    `json:"url"`
	CreatedAt     time.Time `json:"createdAt"`
	Previous      string    `json:"previous,omitempty"`
	Count         int       `json:"count"`
	Viewport      string    `json:"viewport"`
	Imported      bool      `json:"imported,omitempty"`
	Authenticated bool      `json:"authenticated,omitempty"`
	Guided        bool      `json:"guided,omitempty"`
	Resumable     bool      `json:"resumable,omitempty"`
}

type capture struct {
	ID    string `json:"id"`
	URL   string `json:"url"`
	Title string `json:"title"`
	Kind  string `json:"kind"`
	Image string `json:"image"`
}

type snapshot struct {
	summary
	Version int `json:"version"`
	Scope   struct {
		Viewport string `json:"viewport"`
	} `json:"scope"`
	States []capture `json:"states"`
}

func (c catalog) workspace(ctx context.Context, user string) (string, error) {
	var id string
	err := c.db.QueryRow(ctx, "SELECT id::text FROM workspaces WHERE owner_id=$1", user).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		err = c.db.QueryRow(ctx, `INSERT INTO workspaces(owner_id) VALUES ($1)
			ON CONFLICT(owner_id) DO UPDATE SET owner_id=excluded.owner_id RETURNING id::text`, user).Scan(&id)
	}
	return id, err
}

func metadata(data []byte, id string) (*snapshot, error) {
	var m snapshot
	if err := json.Unmarshal(data, &m); err != nil || m.Version != 1 || m.ID != id ||
		!runID.MatchString(m.ID) || !runID.MatchString(m.Project) ||
		m.Previous != "" && !runID.MatchString(m.Previous) || m.CreatedAt.IsZero() ||
		len(m.States) == 0 || len(m.States) > 2000 || len(m.Name) > 320 || len(m.URL) > 4096 {
		return nil, errArchive
	}
	// PostgreSQL text and JSONB cannot contain NULs. Keep the original file intact.
	m.Name = strings.ReplaceAll(m.Name, "\x00", "")
	m.URL = strings.ReplaceAll(m.URL, "\x00", "")
	for i := range m.States {
		state := &m.States[i]
		if state.ID != fmt.Sprintf("s%d", i+1) {
			return nil, errArchive
		}
		state.Title = strings.ReplaceAll(state.Title, "\x00", "")
		state.URL = strings.ReplaceAll(state.URL, "\x00", "")
		state.Image = id + "/" + state.ID + ".jpg"
	}
	m.Count = len(m.States)
	m.Viewport = m.Scope.Viewport
	return &m, nil
}

// Atomic map.json writes are the commit point for scans and resumable checkpoints.
// Reconcile on open so closing the tab mid-run or restarting a service loses no completed work.
func (c catalog) list(ctx context.Context, workspace string) ([]json.RawMessage, error) {
	dir := filepath.Join(c.root, workspace)
	entries, err := os.ReadDir(dir)
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return nil, err
	}
	rows, err := c.db.Query(ctx, "SELECT id,revision FROM runs WHERE workspace_id=$1", workspace)
	if err != nil {
		return nil, err
	}
	known := make(map[string]int64)
	for rows.Next() {
		var id string
		var rev int64
		if err := rows.Scan(&id, &rev); err != nil {
			rows.Close()
			return nil, err
		}
		known[id] = rev
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	for _, entry := range entries {
		id := entry.Name()
		if !entry.IsDir() || !runID.MatchString(id) {
			continue
		}
		path := filepath.Join(dir, id, "map.json")
		info, err := os.Stat(path)
		if errors.Is(err, fs.ErrNotExist) {
			continue
		}
		if err != nil {
			return nil, err
		}
		revision := info.ModTime().UnixNano()
		unchanged := known[id] == revision
		delete(known, id)
		if unchanged {
			continue
		}
		data, err := os.ReadFile(path)
		if err != nil {
			return nil, err
		}
		m, err := metadata(data, id)
		if err != nil {
			return nil, err
		}
		_, err = c.db.Exec(ctx, `INSERT INTO runs (workspace_id,id,project_id,created_at,revision,summary,captures)
			VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (workspace_id,id) DO UPDATE SET
			revision=excluded.revision, project_id=excluded.project_id, created_at=excluded.created_at,
			summary=excluded.summary, captures=excluded.captures`, workspace, id, m.Project, m.CreatedAt, revision, m.summary, m.States)
		if err != nil {
			return nil, err
		}
	}
	for id, rev := range known {
		if _, err := c.db.Exec(ctx, "DELETE FROM runs WHERE workspace_id=$1 AND id=$2 AND revision=$3", workspace, id, rev); err != nil {
			return nil, err
		}
	}
	rows, err = c.db.Query(ctx, "SELECT summary FROM runs WHERE workspace_id=$1 ORDER BY created_at DESC,id", workspace)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	list := []json.RawMessage{}
	for rows.Next() {
		var raw json.RawMessage
		if err := rows.Scan(&raw); err != nil {
			return nil, err
		}
		list = append(list, raw)
	}
	return list, rows.Err()
}

func (c catalog) capacity(workspace string, extra int64, newRun bool) error {
	folder := filepath.Join(c.root, workspace)
	if err := os.MkdirAll(folder, 0700); err != nil {
		return err
	}
	var disk syscall.Statfs_t
	if err := syscall.Statfs(folder, &disk); err != nil {
		return err
	}
	if int64(disk.Bavail)*int64(disk.Bsize) < (4<<30)+extra {
		return errDisk
	}
	count := 0
	return filepath.WalkDir(folder, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if entry.IsDir() {
			if runID.MatchString(entry.Name()) {
				count++
			}
		} else {
			info, err := entry.Info()
			if err != nil {
				return err
			}
			extra += info.Size()
		}
		if newRun && count >= 100 || extra > 512<<20 {
			return errQuota
		}
		return nil
	})
}

func (c catalog) importRun(workspace string, body []byte) (string, error) {
	var archive struct {
		Map     json.RawMessage   `json:"map"`
		Images  map[string]string `json:"images"`
		Consent bool              `json:"consent"`
	}
	var fields map[string]json.RawMessage
	var id string
	if json.Unmarshal(body, &archive) != nil || !archive.Consent ||
		json.Unmarshal(archive.Map, &fields) != nil || json.Unmarshal(fields["id"], &id) != nil {
		return "", errArchive
	}
	m, err := metadata(archive.Map, id)
	if err != nil || len(archive.Images) != m.Count {
		return "", errArchive
	}
	if err := c.capacity(workspace, int64(len(body)), true); err != nil {
		return "", err
	}
	dir := filepath.Join(c.root, workspace)
	dest := filepath.Join(dir, id)
	if _, err := os.Stat(dest); err == nil {
		return "", fs.ErrExist
	}
	tmp, err := os.MkdirTemp(dir, ".import-")
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(tmp)
	for _, state := range m.States {
		b64, ok := strings.CutPrefix(archive.Images[state.ID], "data:image/jpeg;base64,")
		if !ok || len(b64) > 5<<20 {
			return "", errArchive
		}
		config, err := jpeg.DecodeConfig(base64.NewDecoder(base64.StdEncoding, strings.NewReader(b64)))
		if err != nil || config.Width > 4096 || config.Height > 4096 {
			return "", errArchive
		}
		raw, err := base64.StdEncoding.DecodeString(b64)
		if err != nil {
			return "", errArchive
		}
		if err := os.WriteFile(filepath.Join(tmp, state.ID+".jpg"), raw, 0600); err != nil {
			return "", err
		}
	}
	// Uploaded evidence is never used as a script, a replay target or a resumable scan.
	fields["imported"] = json.RawMessage("true")
	delete(fields, "resumable")
	raw, err := json.Marshal(fields)
	if err != nil {
		return "", err
	}
	if err := os.WriteFile(filepath.Join(tmp, "map.json"), raw, 0600); err != nil {
		return "", err
	}
	return id, os.Rename(tmp, dest)
}
