package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"log/slog"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"
	_ "time/tzdata"

	"gitlab.com/dunn.dev/bairn/api/famly"
	"gitlab.com/dunn.dev/bairn/api/immich"
	"gitlab.com/dunn.dev/bairn/internal/albums"
	"gitlab.com/dunn.dev/bairn/internal/asset"
	"gitlab.com/dunn.dev/bairn/internal/config"
	"gitlab.com/dunn.dev/bairn/internal/drift"
	"gitlab.com/dunn.dev/bairn/internal/safehttp"
	"gitlab.com/dunn.dev/bairn/internal/sink"
	"gitlab.com/dunn.dev/bairn/internal/state"
	"gitlab.com/dunn.dev/bairn/internal/sync"
	"gitlab.com/dunn.dev/bairn/internal/tags"
)

// Version is overridden at build time via -ldflags "-X main.Version=...".
var Version = "dev"

// software is the EXIF Software tag: "bairn dev", "bairn 0.6.0" or
// "bairn 0.5.0-3-gabc1234-dirty". A leading "v" from a tag or
// `git describe` is dropped so the tag reads the same either way.
func software(version string) string {
	return "bairn " + strings.TrimPrefix(version, "v")
}

const usage = `usage: bairn <subcommand> [flags]

subcommands:
  login    authenticate against Famly with email and password
  fetch    pull new photos and videos to disk (and Immich, if configured)
  status   print totals for the whole state file (--missing: ids of saved entries without a file)
  version  print the bairn version
  backfill fill state fields from the saved files, offline (backfill upload-sha1)
  verify   ask Immich whether it holds each uploaded entry's bytes (verify [--dry-run])
  prune    delete verified local copies; a dry run unless --apply (prune [--apply])
  repair   re-queue entries whose saved file is gone or pruned, offline (repair missing, repair pruned)
  drift    check the vendor surface for schema drift
  smoke    live contract probe of a sink on a smoke account

run "bairn <sub> -h" for subcommand flags; "bairn --version" prints the version.
`

func main() {
	if len(os.Args) < 2 {
		fmt.Fprint(os.Stderr, usage)
		os.Exit(2)
	}
	switch os.Args[1] {
	case "version", "--version", "-V":
		fmt.Println(versionLine())
		return
	case "-h", "--help", "help":
		fmt.Print(usage)
		return
	}
	ctx, cancel := signalContext()
	defer cancel()

	cfg, err := config.Load()
	if err != nil {
		fmt.Fprintln(os.Stderr, "config:", err)
		os.Exit(2)
	}
	logger := newLogger(cfg.LogFormat)
	slog.SetDefault(logger)

	switch os.Args[1] {
	case "login":
		os.Exit(runLogin(ctx, cfg, logger, os.Args[2:]))
	case "fetch":
		os.Exit(runFetch(ctx, cfg, logger, os.Args[2:]))
	case "status":
		os.Exit(runStatus(ctx, cfg, logger, os.Args[2:]))
	case "backfill":
		os.Exit(runBackfill(ctx, cfg, logger, os.Args[2:]))
	case "verify":
		os.Exit(runVerify(ctx, cfg, logger, os.Args[2:]))
	case "prune":
		os.Exit(runPrune(ctx, cfg, logger, os.Args[2:]))
	case "repair":
		os.Exit(runRepair(ctx, cfg, logger, os.Args[2:]))
	case "drift":
		os.Exit(runDrift(ctx, cfg, logger, os.Args[2:]))
	case "smoke":
		os.Exit(runSmoke(ctx, cfg, logger, os.Args[2:]))
	default:
		fmt.Fprintf(os.Stderr, "unknown subcommand: %s\n\n%s", os.Args[1], usage)
		os.Exit(2)
	}
}

func signalContext() (context.Context, context.CancelFunc) {
	return signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
}

func newLogger(format string) *slog.Logger {
	switch format {
	case "text":
		return slog.New(slog.NewTextHandler(os.Stderr, &slog.HandlerOptions{Level: slog.LevelInfo}))
	default:
		return slog.New(slog.NewJSONHandler(os.Stderr, &slog.HandlerOptions{Level: slog.LevelInfo}))
	}
}

// runFetch implements the fetch subcommand.
func runFetch(ctx context.Context, cfg *config.Config, logger *slog.Logger, args []string) (code int) {
	fs := flag.NewFlagSet("fetch", flag.ExitOnError)
	maxPages := fs.Int("max-pages", 3, "stop after this many feed pages (0 = unlimited)")
	tz := fs.String("tz", cfg.Zone, "IANA zone for videos in posts with no zoned image (default: the machine's local zone, logged at start)")
	dryRun := fs.Bool("dry-run", false, "enumerate without saving or uploading")
	source := fs.String("source", "all", "feed filter: all (every image and video), tagged (only images tagged with one of our children), or liked (only images liked by a household login)")
	saveDir := fs.String("save-dir", cfg.SaveDir, "root directory for saved photos and videos")
	noImmich := fs.Bool("no-immich", false, "save to disk only; skip Immich even when configured")
	filenamePat := fs.String("filename-pattern", "", "filename template (default: "+sink.DefaultFilenamePattern+")")
	dirPat := fs.String("dir-pattern", "", "directory template under save-dir (default: "+sink.DefaultDirPattern+")")
	includeSystem := fs.Bool("include-system-posts", false, "include automated Famly posts (check-ins, sign-outs); off by default to keep templated text out of photo captions")
	albumsOn := fs.Bool("albums", cfg.Albums, "file uploads into Immich month and year albums named from the post date, using the default patterns for any not set below")
	albumMonth := fs.String("album-month", cfg.AlbumMonth, "month album name pattern (%Y %m %B %b); setting it enables that album. With --albums: \""+albums.DefaultMonthPattern+"\"")
	albumYear := fs.String("album-year", cfg.AlbumYear, "year album name pattern; setting it enables that album. With --albums: \""+albums.DefaultYearPattern+"\"")
	albumShare := fs.String("album-share", cfg.AlbumShare, "comma-separated Immich user IDs (UUIDs) to share a newly created album with as editors")
	tagName := fs.String("tag", cfg.Tag, "Immich tag put on every upload (created once per run in the key owner's account; never removed); BAIRN_TAG sets the default")
	noTag := fs.Bool("no-tag", cfg.NoTag, "do not tag uploads in Immich (BAIRN_NO_TAG=1)")
	allowMissingState := fs.Bool("allow-missing-state", false, "upload even though the state file is absent and the save dir already holds media (every file would be treated as new)")
	progressEvery := fs.Int("progress-every", cfg.ProgressEvery, "log a progress line every N feed pages (0 = off); BAIRN_PROGRESS_EVERY sets the default")
	retryFailed := fs.Bool("retry-failed", false, "revisit only state entries that failed to download or save, without walking the whole feed; the walk jumps to each entry's post date and stops after the oldest. --max-pages 0 unless set; works with --dry-run")
	retryGone := fs.Bool("retry-gone", false, "with --retry-failed, also revisit entries an earlier retry marked gone (post not in the feed); a find clears the mark, another covering miss sets it again")
	if err := fs.Parse(args); err != nil {
		return 2
	}
	if *retryGone && !*retryFailed {
		fmt.Fprintln(os.Stderr, "fetch: --retry-gone needs --retry-failed")
		return 2
	}
	if *progressEvery < 0 {
		fmt.Fprintln(os.Stderr, "fetch: --progress-every must be 0 or more")
		return 2
	}
	set := map[string]bool{}
	fs.Visit(func(f *flag.Flag) { set[f.Name] = true })
	if *retryFailed {
		if err := checkRetryFailed(set); err != nil {
			fmt.Fprintln(os.Stderr, "fetch:", err)
			return 2
		}
		if !set["max-pages"] {
			*maxPages = 0
		}
	}

	zone, err := resolveZone(*tz)
	if err != nil {
		fmt.Fprintln(os.Stderr, "fetch:", err)
		return 2
	}

	logger.Info("zone for zoneless posts", "zone", zone.String(),
		"offsetNow", time.Now().In(zone).Format("-07:00"))

	src := sync.Source(*source)
	if err := src.Validate(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		return 2
	}

	if err := cfg.Validate("fetch"); err != nil {
		fmt.Fprintln(os.Stderr, err)
		return 2
	}

	disk, err := sink.NewDisk(*saveDir, *filenamePat, *dirPat)
	if err != nil {
		fmt.Fprintln(os.Stderr, "save-dir:", err)
		return 2
	}

	if err := checkStateGuard(cfg.StatePath, *saveDir, *allowMissingState); err != nil {
		fmt.Fprintln(os.Stderr, "fetch:", err)
		return 2
	}
	if !*dryRun {
		if n := asset.SweepStaleTemps(*saveDir, 24*time.Hour); n > 0 {
			logger.Info("removed stale partial downloads", "count", n)
		}
	}

	var immichSink *sink.Immich
	var filer *albums.Filer
	var tagger *tags.Tagger
	if !*noImmich && cfg.ImmichBaseURL != "" && cfg.ImmichAPIKey != "" {
		ic := immich.New(cfg.ImmichBaseURL, cfg.ImmichAPIKey, immich.WithLogger(logger))
		immichSink = sink.NewImmich(ic)
		acfg, err := albumConfig(*albumsOn, *albumMonth, *albumYear, *albumShare, zone)
		if err != nil {
			fmt.Fprintln(os.Stderr, "fetch:", err)
			return 2
		}
		if acfg.Enabled() {
			filer = albums.New(ic, acfg, logger)
		}
		if !*noTag {
			if err := tags.ValidateName(*tagName); err != nil {
				fmt.Fprintln(os.Stderr, "fetch: --tag:", err)
				return 2
			}
			tagger = tags.New(ic, *tagName, logger)
		}
	}

	st, err := state.Open(ctx, cfg.StatePath)
	if err != nil {
		fmt.Fprintln(os.Stderr, "state:", err)
		return 1
	}
	defer closeState(st, logger, &code)

	// Built after state.Open so the session write sits under the state
	// lock: two runs cannot race over the file.
	tokenSrc := buildTokenSource(cfg, *dryRun, true, logger)
	fc := famly.New(tokenSrc, famlyOpts(cfg)...)

	var logins, children map[string]struct{}
	if src == sync.SourceTagged || src == sync.SourceLiked {
		logins, children, err = householdSets(ctx, fc, logger)
		if err != nil {
			return 1
		}
		// Trap A: a token that mints fine but resolves to no
		// children/logins makes shouldDownloadImage return false for
		// every image; the run would walk pages and save nothing
		// silently. Fail loudly with a hint at the most likely cause.
		if src == sync.SourceTagged && len(children) == 0 {
			fmt.Fprintln(os.Stderr, "fetch: --source=tagged but no household children visible. Verify the token belongs to an enrolled caregiver (run \"bairn login\" to see Roles2).")
			return 2
		}
		if src == sync.SourceLiked && len(logins) == 0 {
			fmt.Fprintln(os.Stderr, "fetch: --source=liked but no household logins resolved. Verify the token's /me response includes a loginId and at least one Relation.")
			return 2
		}
	}

	res, err := sync.Run(ctx, sync.Deps{
		Famly: fc, Disk: disk, Immich: immichSink, Albums: filer, Tags: tagger, State: st, Logger: logger,
		HTTP: safehttp.NewDownloadClient(),
	}, sync.Options{
		MaxPages:           *maxPages,
		DryRun:             *dryRun,
		Source:             src,
		Zone:               zone,
		HouseholdLogins:    logins,
		HouseholdChildren:  children,
		Software:           software(Version),
		IncludeSystemPosts: *includeSystem,
		RetryFailed:        *retryFailed,
		RetryGone:          *retryGone,
		ProgressEvery:      *progressEvery,
	})
	if err != nil {
		logger.Error("fetch", "err", err)
		return 1
	}
	enc := json.NewEncoder(os.Stdout)
	enc.SetIndent("", "  ")
	_ = enc.Encode(res)
	return fetchExitCode(res, os.Stderr)
}

// fetchExitCode reports the run summary problems to w and returns the
// fetch exit status: 1 when any item failed to download or save, any
// upload failed or any album operation failed, so a scheduler never
// records a partial run as a success.
func fetchExitCode(res sync.Result, w io.Writer) int {
	code := 0
	if res.Errors > 0 {
		fmt.Fprintf(w, "fetch: %d item(s) failed to download or save; rerun to retry\n", res.Errors)
		code = 1
	}
	if res.StateErrors > 0 {
		fmt.Fprintf(w, "fetch: %d state-file write(s) failed; check free space and permissions on the state path, then rerun\n", res.StateErrors)
		code = 1
	}
	if res.UploadFailed > 0 {
		fmt.Fprintf(w, "fetch: %d asset(s) saved to disk but not uploaded to Immich; rerun to retry\n", res.UploadFailed)
		code = 1
	}
	if res.AlbumErrors > 0 {
		fmt.Fprintf(w, "fetch: %d Immich album operation(s) failed; the assets are uploaded but not filed (check the API key has album.read, album.create and albumAsset.create)\n", res.AlbumErrors)
		code = 1
	}
	if res.TagErrors > 0 {
		fmt.Fprintf(w, "fetch: %d Immich tag operation(s) failed; the assets are uploaded but untagged, and a rerun tags them (check the API key has tag.create and tag.asset, or pass --no-tag)\n", res.TagErrors)
		code = 1
	}
	return code
}

// closeState closes the state store at the end of a command. A failed
// close can mean the final flush did not reach disk, so it is logged
// and turns a clean exit into 1.
func closeState(st io.Closer, logger *slog.Logger, code *int) {
	if err := st.Close(); err != nil {
		logger.Error("state close", "err", err)
		if *code == 0 {
			*code = 1
		}
	}
}

// householdSets resolves the login and child ID sets the tagged and
// liked sources filter on. Any failure is returned (and logged): a
// partial set would silently drop household images.
func householdSets(ctx context.Context, fc *famly.Client, logger *slog.Logger) (logins, children map[string]struct{}, err error) {
	me, err := fc.Me(ctx)
	if err != nil {
		logger.Error("fetch /me", "err", err)
		return nil, nil, err
	}
	logins = map[string]struct{}{me.LoginID: {}}
	children = map[string]struct{}{}
	for _, r := range me.Roles2 {
		children[r.TargetID] = struct{}{}
		rels, err := fc.Relations(ctx, r.TargetID)
		if err != nil {
			logger.Error("fetch /relations: household set incomplete, aborting before sync", "child", r.TargetID, "err", err)
			return nil, nil, err
		}
		for _, rel := range rels {
			if rel.LoginID != "" {
				logins[rel.LoginID] = struct{}{}
			}
		}
	}
	return logins, children, nil
}

// statusStore is the slice of the state store runStatus uses.
type statusStore interface {
	io.Closer
	Stats(ctx context.Context) (state.Summary, error)
	SavedFiles() []state.SavedFile
}

// openStatusState opens the store for status; tests replace it.
var openStatusState = func(ctx context.Context, path string) (statusStore, error) {
	return state.Open(ctx, path)
}

// runStatus implements the status subcommand.
func runStatus(ctx context.Context, cfg *config.Config, logger *slog.Logger, args []string) (code int) {
	fs := flag.NewFlagSet("status", flag.ExitOnError)
	missing := fs.Bool("missing", false, "print the ids of saved entries whose file is missing, one per line")
	if err := fs.Parse(args); err != nil {
		return 2
	}
	st, err := openStatusState(ctx, cfg.StatePath)
	if err != nil {
		fmt.Fprintln(os.Stderr, "state:", err)
		return 1
	}
	defer closeState(st, logger, &code)
	sm, err := st.Stats(ctx)
	if err != nil {
		logger.Error("stats", "err", err)
		return 1
	}
	// Stat only, never hash: status stays fast and read-only.
	var missingIDs []string
	for _, f := range st.SavedFiles() {
		if _, err := statSaved(f.SavedPath); err != nil {
			missingIDs = append(missingIDs, f.ID)
		}
	}
	if *missing {
		for _, id := range missingIDs {
			fmt.Println(id)
		}
		return 0
	}
	out := struct {
		state.Summary
		MissingFile int `json:"missingFile"`
	}{sm, len(missingIDs)}
	enc := json.NewEncoder(os.Stdout)
	enc.SetIndent("", "  ")
	_ = enc.Encode(out)
	return 0
}

// runDrift hits the endpoints in a TOML manifest, computes
// JSON-key-only shape signatures, optionally diffs against a prior
// baseline, and writes fresh signatures to an output directory.
//
// Exit codes: 0 = no drift (or no diff requested), 1 = drift found,
// 2 = configuration or transport error. The non-zero-on-drift
// behaviour fails a CI job on real changes only.
func runDrift(ctx context.Context, cfg *config.Config, logger *slog.Logger, args []string) int {
	fs := flag.NewFlagSet("drift", flag.ContinueOnError)
	manifestPath := fs.String("manifest", "discovery/probe/manifest.toml", "TOML manifest path")
	outDir := fs.String("out-dir", "discovery/baselines/current", "directory for written shape signatures")
	diffDir := fs.String("diff", "", "prior baseline directory to diff against (optional)")
	anonymize := fs.Bool("anonymize", false, "replace array length markers <n=N> with <n=*> so household-side cardinality (e.g. number of relations) does not leak into committed baselines")
	if err := fs.Parse(args); err != nil {
		return 2
	}

	if err := cfg.Validate("drift"); err != nil {
		logger.Error("drift", "phase", "config", "err", err)
		return 2
	}

	m, err := drift.LoadManifest(*manifestPath)
	if err != nil {
		logger.Error("drift", "phase", "manifest", "err", err)
		return 2
	}
	logger.Info("drift",
		"manifest", *manifestPath,
		"endpoints", len(m.Endpoints),
		"out_dir", *outDir,
		"diff", *diffDir,
	)

	// Token resolution by manifest. Famly's auth_env is FAMLY_ACCESS_TOKEN;
	// with credentials (FAMLY_EMAIL+FAMLY_PASSWORD) the gate ignores any
	// static or cached token and logs in fresh, since Probe takes a plain
	// string and could not heal a stale one.
	// Other vendors (Immich's IMMICH_API_KEY, etc.) flow through Probe's
	// env-fallback unchanged: leaving Token empty makes Probe read
	// os.Getenv(m.AuthEnv).
	var token string
	if m.AuthEnv == "FAMLY_ACCESS_TOKEN" {
		tokenSrc := buildTokenSource(cfg, true, false, logger)
		token, err = tokenSrc.Token(ctx)
		if err != nil {
			logger.Error("drift", "phase", "token", "err", err)
			return 2
		}
		if token == "" {
			logger.Error("drift", "phase", "token", "err", "resolved Famly token is empty; check FAMLY_EMAIL/FAMLY_PASSWORD or FAMLY_ACCESS_TOKEN are visible to the pipeline (protected vars need a protected ref)")
			return 2
		}
	}

	opts := drift.ProbeOptions{
		Logger:  logger,
		Token:   token,
		Shape:   drift.ShapeOpts{AnonymizeCounts: *anonymize},
		Schemas: driftSchemas,
	}
	// A --diff baseline that cannot be read for an endpoint must not
	// pass for a healthy gate: record those endpoints and fail below.
	noBaseline := map[string]error{}
	if *diffDir != "" {
		opts.Compare = func(id string) (any, bool) {
			sig, err := drift.ReadSignature(*diffDir, id)
			if err != nil {
				noBaseline[id] = err
				return nil, false
			}
			return sig, true
		}
	}

	results, err := drift.Probe(ctx, m, opts)
	if err != nil {
		logger.Error("drift", "phase", "probe", "err", err)
		return 2
	}

	driftCount := 0
	writeFails := 0
	transportFails := 0
	// With --anonymize the body size is left out: it tracks household
	// cardinality (role counts, how much the feed holds), which the
	// shapes hide, and the log of a scheduled job is public.
	size := func(n int) string {
		if *anonymize {
			return ""
		}
		return fmt.Sprintf(", %dB", n)
	}
	for _, r := range results {
		switch {
		case r.Error != "":
			transportFails++
			fmt.Printf("  %s: ERROR %s\n", r.ID, r.Error)
		case r.NotJSON:
			transportFails++
			fmt.Printf("  %s: HTTP %d%s, not JSON\n", r.ID, r.Status, size(r.BodySize))
		case r.Status < 200 || r.Status > 299:
			transportFails++
			fmt.Printf("  %s: HTTP %d%s, not 2xx\n", r.ID, r.Status, size(r.BodySize))
		default:
			if err := drift.WriteSignature(*outDir, r.ID, r.Signature); err != nil {
				logger.Error("drift", "phase", "write", "id", r.ID, "err", err)
				writeFails++
			}
			switch {
			case len(r.Drift) > 0:
				driftCount++
				fmt.Printf("  %s: HTTP %d%s, DRIFT (%d changes)\n", r.ID, r.Status, size(r.BodySize), len(r.Drift))
				for _, d := range r.Drift {
					fmt.Printf("    %s\n", d)
				}
			case noBaseline[r.ID] != nil:
				fmt.Printf("  %s: HTTP %d%s, NO BASELINE\n", r.ID, r.Status, size(r.BodySize))
			case *diffDir != "":
				fmt.Printf("  %s: HTTP %d%s, ok\n", r.ID, r.Status, size(r.BodySize))
			default:
				fmt.Printf("  %s: HTTP %d%s\n", r.ID, r.Status, size(r.BodySize))
			}
		}
	}

	// A failed endpoint is not a pass: an HTML error page or a timeout
	// must not read as a healthy gate.
	if transportFails > 0 {
		logger.Error("drift", "phase", "transport", "failed", transportFails)
		return 2
	}

	if len(noBaseline) > 0 {
		for id, err := range noBaseline {
			logger.Error("drift", "phase", "compare", "id", id, "diff_dir", *diffDir, "err", err)
		}
		logger.Error("drift", "phase", "compare", "hint", "seed the baseline first: bairn drift --anonymize --out-dir "+*diffDir+" (then commit)")
		return 2
	}

	if writeFails > 0 {
		return 2
	}
	if driftCount > 0 {
		return 1
	}
	return 0
}

// buildTokenSource prefers credentials when present for self-healing
// cron (reusing the stored session so it logs in only when the token
// expires); otherwise it falls back to the static token. readOnly keeps
// the session file from being written.
func buildTokenSource(cfg *config.Config, readOnly, seed bool, logger *slog.Logger) famly.TokenSource {
	if cfg.FamlyEmail != "" && cfg.FamlyPassword != "" {
		return sessionTokenSource(cfg, readOnly, seed, logger)
	}
	return famly.NewStaticToken(cfg.FamlyAccessToken)
}

func famlyOpts(cfg *config.Config) []famly.Option {
	var opts []famly.Option
	if cfg.FamlyBaseURL != "" {
		opts = append(opts, famly.WithBaseURL(cfg.FamlyBaseURL))
	}
	return opts
}

// resolveZone maps --tz / BAIRN_TZ to a location; empty is the
// machine's local zone.
func resolveZone(name string) (*time.Location, error) {
	if name == "" {
		return time.Local, nil
	}
	loc, err := time.LoadLocation(name)
	if err != nil {
		return nil, fmt.Errorf("--tz %q: %w", name, err)
	}
	return loc, nil
}
