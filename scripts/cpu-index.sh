#!/usr/bin/env bash
# Public citation data only. Do not mount a checkout, home directory, credentials or Docker socket.
set -euo pipefail
: "${RUNNER_TEMP:?}" "${GITHUB_SHA:?}" "${GITHUB_RUN_ID:?}"
runtime=ollama/ollama@sha256:a5409cb903d30f9cd67e9f430dd336ddc9274e16fd78f75b675c42065991b4fd
dir="$RUNNER_TEMP/public-index"
weights="$RUNNER_TEMP/public-weights"
mkdir -m 700 "$weights"
uid="$(id -u):$(id -g)"
options=(--cap-drop ALL --security-opt no-new-privileges --user "$uid" --pids-limit 256 --memory=8g
  --read-only --tmpfs /tmp:rw,exec,nosuid,size=1g)
envs=(-e OLLAMA_HOST=127.0.0.1:11434 -e HOME=/tmp -e OLLAMA_MODELS=/models -e OLLAMA_NUM_PARALLEL=1)
cleanup() { docker rm -f cpu-index cpu-fetch >/dev/null 2>&1 || true; }
trap cleanup EXIT
docker pull "$runtime"
docker pull python:3.12-slim
python_image=$(docker image inspect python:3.12-slim --format '{{.Id}}')
echo "$python_image" > "$dir/python-image.txt"
docker run -d --name cpu-fetch "${options[@]}" "${envs[@]}" -v "$weights:/models" "$runtime"
sleep 4
for m in qwen2.5:1.5b granite3.3:2b; do
  docker exec cpu-fetch ollama pull "$m" 2>/dev/null
done
docker rm -f cpu-fetch
docker run -d --network none --name cpu-index "${options[@]}" "${envs[@]}" -v "$weights:/models:ro" "$runtime"
sleep 4
test "$(docker inspect -f '{{.HostConfig.NetworkMode}}' cpu-index)" = none
docker exec cpu-index ollama list
docker run --rm --network container:cpu-index "${options[@]}" \
  -v "$PWD/scripts/abstract_review.py:/review.py:ro" -v "$dir:/records" \
  "$python_image" python -I -B /review.py /records "$GITHUB_SHA" "$GITHUB_RUN_ID"
