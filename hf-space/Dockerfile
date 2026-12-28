# Shadow-Core-1.7B — OpenAI-compatible API on Hugging Face Spaces (CPU).
#
# Runs llama.cpp's `llama-server`, which implements the OpenAI REST schema:
#   POST /v1/chat/completions   (streaming + non-streaming, chat_template_kwargs)
#   POST /v1/completions
#   GET  /v1/models
#   GET  /health
# plus the built-in chat UI at "/" (handy for quick manual testing).
#
# The GGUF is downloaded from the Hub at BUILD time and baked into the image,
# so every cold start skips the download and goes straight to model load.
# The llama-server ENTRYPOINT comes from the base image; CMD below only adds
# the server arguments.
FROM ghcr.io/ggml-org/llama.cpp:server

ARG MODEL_URL="https://huggingface.co/shadowtalkai/Shadow-Core-1.7B/resolve/main/gguf/Shadow-Core-1.7B-Q4_K_M.gguf"
ARG MODEL_FILE="Shadow-Core-1.7B-Q4_K_M.gguf"
ENV MODEL_PATH="/models/${MODEL_FILE}"

RUN mkdir -p /models \
 && curl -fL --retry 5 --retry-delay 5 -o "$MODEL_PATH" "$MODEL_URL" \
 && chmod a+r "$MODEL_PATH" \
 && rm -rf /tmp/* /var/tmp/*

# Hugging Face Spaces route the container's port 7860 (matches app_port in
# README.md). Authentication is OPTIONAL: add a Space Secret named
# LLAMA_API_KEY and the server (env twin of --api-key) starts requiring
# "Authorization: Bearer <key>" on every request. Without it the endpoint
# is open to anyone holding the Space URL.
#
# NOTE: keep --model in sync with MODEL_FILE above if you ever change the file.
EXPOSE 7860
CMD ["--host", "0.0.0.0", "--port", "7860", "--model", "/models/Shadow-Core-1.7B-Q4_K_M.gguf", "--alias", "Shadow-Core-1.7B", "--ctx-size", "4096", "--threads", "2", "--jinja", "--reasoning-format", "deepseek"]
