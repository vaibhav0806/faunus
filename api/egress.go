package main

import (
	"context"
	"errors"
	"io"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"regexp"
	"strings"
	"time"
)

var nonPublic = []netip.Prefix{
	netip.MustParsePrefix("0.0.0.0/8"), netip.MustParsePrefix("10.0.0.0/8"),
	netip.MustParsePrefix("100.64.0.0/10"), netip.MustParsePrefix("127.0.0.0/8"),
	netip.MustParsePrefix("169.254.0.0/16"), netip.MustParsePrefix("172.16.0.0/12"),
	netip.MustParsePrefix("192.0.0.0/24"), netip.MustParsePrefix("192.0.2.0/24"),
	netip.MustParsePrefix("192.88.99.0/24"), netip.MustParsePrefix("192.168.0.0/16"),
	netip.MustParsePrefix("198.18.0.0/15"), netip.MustParsePrefix("198.51.100.0/24"),
	netip.MustParsePrefix("203.0.113.0/24"), netip.MustParsePrefix("224.0.0.0/4"),
	netip.MustParsePrefix("240.0.0.0/4"),
}

var (
	errDestination = errors.New("use a public website on HTTP or HTTPS")
	hostLabel      = regexp.MustCompile(`^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$`)
)

type destinations struct {
	excluded map[netip.Addr]bool
	lookup   func(context.Context, string, string) ([]netip.Addr, error)
}

func newDestinations(excluded string) destinations {
	d := destinations{make(map[netip.Addr]bool), net.DefaultResolver.LookupNetIP}
	for _, s := range strings.Split(excluded, ",") {
		if s != "" {
			d.excluded[netip.MustParseAddr(strings.TrimSpace(s))] = true
		}
	}
	return d
}

func (d destinations) public(ip netip.Addr) bool {
	// Only use public IPv4. IPv6-only targets require a separate policy for transition ranges.
	if !ip.Is4() || !ip.IsGlobalUnicast() || d.excluded[ip] {
		return false
	}
	for _, block := range nonPublic {
		if block.Contains(ip) {
			return false
		}
	}
	return true
}

func (d destinations) resolve(ctx context.Context, hostname string) (string, error) {
	host := strings.ToLower(strings.TrimSuffix(hostname, "."))
	if ip, err := netip.ParseAddr(host); err == nil {
		if !d.public(ip) {
			return "", errDestination
		}
		return ip.String(), nil
	}
	if !strings.Contains(host, ".") || len(host) > 253 || host == "faunus.0xvaibhav.com" {
		return "", errDestination
	}
	for _, suffix := range []string{".localhost", ".local", ".internal", ".home.arpa", ".lan", ".invalid", ".test"} {
		if strings.HasSuffix(host, suffix) {
			return "", errDestination
		}
	}
	for _, label := range strings.Split(host, ".") {
		if !hostLabel.MatchString(label) {
			return "", errDestination
		}
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	ips, err := d.lookup(ctx, "ip4", host+".")
	if err != nil || len(ips) == 0 {
		return "", errDestination
	}
	for _, ip := range ips {
		if !d.public(ip) {
			return "", errDestination
		}
	}
	return ips[0].String(), nil
}

func (d destinations) validate(ctx context.Context, address string) error {
	u, err := url.Parse(address)
	if err != nil || u.Host == "" || u.User != nil || len(address) > 4096 ||
		(u.Scheme != "http" && u.Scheme != "https") ||
		(u.Port() != "" && !(u.Scheme == "http" && u.Port() == "80" || u.Scheme == "https" && u.Port() == "443")) {
		return errDestination
	}
	_, err = d.resolve(ctx, u.Hostname())
	return err
}

// Dial the address we checked, including for each redirected request and subresource.
func (d destinations) dial(ctx context.Context, network, address string) (net.Conn, error) {
	host, port, err := net.SplitHostPort(address)
	if err != nil || port != "80" && port != "443" {
		return nil, errDestination
	}
	ip, err := d.resolve(ctx, host)
	if err != nil {
		return nil, err
	}
	dialer := net.Dialer{Timeout: 8 * time.Second}
	return dialer.DialContext(ctx, "tcp4", net.JoinHostPort(ip, port))
}

func (d destinations) proxy() http.Handler {
	transport := &http.Transport{DialContext: d.dial, DisableCompression: true,
		ResponseHeaderTimeout: 15 * time.Second, IdleConnTimeout: 15 * time.Second}
	slots := make(chan struct{}, 96)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		select {
		case slots <- struct{}{}:
			defer func() { <-slots }()
		default:
			http.Error(w, "Busy", 503)
			return
		}
		if r.Method == http.MethodConnect {
			_, port, err := net.SplitHostPort(r.Host)
			if err != nil || port != "443" || r.URL.User != nil {
				http.Error(w, "Destination unavailable", 403)
				return
			}
			upstream, err := d.dial(r.Context(), "tcp", r.Host)
			if err != nil {
				http.Error(w, "Destination unavailable", 403)
				return
			}
			defer upstream.Close()
			client, rw, err := http.NewResponseController(w).Hijack()
			if err != nil {
				return
			}
			defer client.Close()
			deadline := time.Now().Add(2 * time.Minute)
			client.SetDeadline(deadline)
			upstream.SetDeadline(deadline)
			if _, err := io.WriteString(client, "HTTP/1.1 200 Connection Established\r\n\r\n"); err != nil {
				return
			}
			go func() {
				io.CopyN(upstream, rw.Reader, 8<<20)
				upstream.Close()
			}()
			io.CopyN(client, upstream, 64<<20)
			return
		}
		if r.Method != "GET" && r.Method != "HEAD" || r.URL.Scheme != "http" ||
			r.URL.User != nil || r.URL.Host == "" || r.URL.Port() != "" && r.URL.Port() != "80" ||
			r.ContentLength != 0 || r.Header.Get("Upgrade") != "" {
			http.Error(w, "Unsupported request", 403)
			return
		}
		r.RequestURI = ""
		r.Host = r.URL.Host
		r.Header.Del("Proxy-Authorization")
		r.Header.Del("Proxy-Connection")
		r.Header.Del("Connection")
		response, err := transport.RoundTrip(r)
		if err != nil {
			http.Error(w, "Destination unavailable", 403)
			return
		}
		defer response.Body.Close()
		for name, values := range response.Header {
			w.Header()[name] = values
		}
		w.WriteHeader(response.StatusCode)
		io.CopyN(w, response.Body, 32<<20)
	})
}
