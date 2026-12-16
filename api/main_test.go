package main

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"os"
	"path/filepath"
	"strconv"
	"testing"
	"time"
)

func TestServiceGrant(t *testing.T) {
	s := service{apiKey: "test-key"}
	r := httptest.NewRequest("POST", "/api/scan", nil)
	body := []byte(`{"url":"https://example.org"}`)
	sign := func(issued int64) {
		ts := strconv.FormatInt(issued, 10)
		h := hmac.New(sha256.New, []byte(s.apiKey))
		fmt.Fprintf(h, "POST\n/api/scan\nowner\n%s\n%x", ts, sha256.Sum256(body))
		r.Header.Set("X-User", "owner")
		r.Header.Set("X-Time", ts)
		r.Header.Set("X-Signature", fmt.Sprintf("%x", h.Sum(nil)))
	}
	now := time.Now().Unix()
	sign(now)
	if s.verified(r, body) != "owner" {
		t.Fatal("valid request rejected")
	}
	if s.verified(r, nil) != "" {
		t.Fatal("body change accepted")
	}
	for _, change := range []func(*http.Request){
		func(r *http.Request) { r.Header.Set("X-User", "someone_else") },
		func(r *http.Request) { r.Header.Del("X-Signature") },
		func(r *http.Request) { r.URL.Path = "/api/remove" },
		func(r *http.Request) { r.URL.RawQuery = "waiting=123" },
		func(r *http.Request) { r.Method = "GET" },
	} {
		other := r.Clone(context.Background())
		change(other)
		if s.verified(other, body) != "" {
			t.Fatal("altered request accepted")
		}
	}
	for _, ts := range []int64{now - 35, now + 90} {
		sign(ts)
		if s.verified(r, body) != "" {
			t.Fatal("out of window signature accepted")
		}
	}
	response := httptest.NewRecorder()
	s.ServeHTTP(response, httptest.NewRequest("GET", "/api/maps", nil))
	if response.Code != 401 {
		t.Fatal("unsigned call must fail before workspace lookup")
	}
}

func TestPublicBrowserDestinations(t *testing.T) {
	d := newDestinations("9.9.9.9")
	d.lookup = func(ctx context.Context, network, host string) ([]netip.Addr, error) {
		if network != "ip4" {
			t.Fatal("unexpected address family")
		}
		switch host {
		case "site.example.":
			return []netip.Addr{netip.MustParseAddr("93.184.216.34")}, nil
		case "mixed.example.":
			return []netip.Addr{netip.MustParseAddr("93.184.216.34"), netip.MustParseAddr("10.0.0.1")}, nil
		case "alias.example.":
			return []netip.Addr{netip.MustParseAddr("9.9.9.9")}, nil
		}
		return nil, errDestination
	}
	for _, address := range []string{"https://site.example/", "https://SITE.example:443/user", "http://site.example:80", "https://93.184.216.34"} {
		if err := d.validate(t.Context(), address); err != nil {
			t.Errorf("rejected %s", address)
		}
	}
	for _, address := range []string{"https://mixed.example", "http://alias.example", "http://9.9.9.9", "http://localhost",
		"http://localhost.", "http://db.internal", "http://169.254.169.254", "https://[::1]", "http://[::ffff:127.0.0.1]",
		"http://127.0.0.9", "http://192.168.1.25", "http://172.17.0.1", "http://10.0.0.5", "http://100.64.0.1",
		"http://0.0.0.0", "https://198.18.0.2", "ftp://site.example", "https://site.example:8080", "https://site.example:80",
		"http://u:p@site.example", "file:///tmp/test", "http://127.1", "https://faunus.0xvaibhav.com"} {
		if d.validate(t.Context(), address) == nil {
			t.Errorf("accepted %s", address)
		}
	}
	for _, req := range []*http.Request{
		httptest.NewRequest("CONNECT", "127.0.0.1:443", nil),
		httptest.NewRequest("CONNECT", "site.example:25", nil),
		httptest.NewRequest("GET", "http://mixed.example", nil),
		httptest.NewRequest("GET", "http://site.example:8080", nil),
		httptest.NewRequest("POST", "http://site.example", nil),
	} {
		w := httptest.NewRecorder()
		d.proxy().ServeHTTP(w, req)
		if w.Code != 403 {
			t.Errorf("%s %s returned %d", req.Method, req.URL, w.Code)
		}
	}
}

func TestImportNamespaces(t *testing.T) {
	c := catalog{root: t.TempDir()}
	file, err := os.ReadFile("../tests/fixtures/examples/github.json")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := c.importRun("first", file); !errors.Is(err, errArchive) {
		t.Fatal("missing consent accepted")
	}
	body := bytes.Replace(file, []byte("{"), []byte(`{"consent":true,`), 1)
	id, err := c.importRun("first", body)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := c.importRun("first", body); !errors.Is(err, fs.ErrExist) {
		t.Fatal("existing evidence can be overwritten")
	}
	if _, err := c.importRun("second", body); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(filepath.Join(c.root, "first", id, "map.json"))
	if err != nil {
		t.Fatal(err)
	}
	info, err := metadata(data, id)
	if err != nil || !info.Imported || info.Resumable || info.States[0].Image != id+"/s1.jpg" {
		t.Fatal("imported evidence is not marked read-only")
	}
	if err := os.RemoveAll(filepath.Join(c.root, "second", id)); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(c.root, "first", info.States[0].Image)); err != nil {
		t.Fatal(err)
	}
	var invalid map[string]json.RawMessage
	if err := json.Unmarshal(body, &invalid); err != nil {
		t.Fatal(err)
	}
	invalid["images"] = json.RawMessage(`{"s1":"data:image/jpeg;base64,dGVzdA=="}`)
	bad, _ := json.Marshal(invalid)
	if _, err := c.importRun("third", bad); !errors.Is(err, errArchive) {
		t.Fatal("malformed image list accepted")
	}
	for _, path := range []string{"/api/maps/../other", "/api/maps/" + id + "/../../private", "/api/maps/" + id + "/s1.svg", "/api/maps/" + id + "/s1.jpg/extra"} {
		if fileRoute.MatchString(path) {
			t.Fatal("invalid file route", path)
		}
	}
}
