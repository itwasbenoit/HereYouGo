# Tracing benchmark

Measures the SVG tracer (`src/tools/image-svg`) on a set of pictures: how closely the SVG, drawn again, matches the
picture (SSIM, PSNR), how big the SVG is, how many shapes, how long it took. Used to choose the defaults in
`settings.ts` and `pipeline.ts`. Results and what they led to: `docs/tracing-benchmark.md`.

```sh
mkdir -p /tmp/bench/corpus && cd /tmp/bench && npm i pngjs jpeg-js @visioncortex/vtracer playwright
python3 <repo>/scripts/trace-bench/make-corpus.py /tmp/bench/corpus      # synthetic pictures
# add real ones by hand: app icons (sips -s format png X.icns), a few photos, a phone scan
node <repo>/scripts/trace-bench/real.mjs out1        # the app's own pipeline, one SVG per picture and look
PLAYWRIGHT=/path/to/node_modules/ node <repo>/scripts/trace-bench/score.mjs out1   # draws them in Chromium, scores
python3 <repo>/scripts/trace-bench/agg.py out1
```

`sweep.mjs out look '{"name": {"filterSpeckle": 8, "_t": {"colors": 12}}}'` tries tracer options (or settings under `_t`)
on one look. Run it with `CORPUS=<dir>` to use a smaller set of pictures.
