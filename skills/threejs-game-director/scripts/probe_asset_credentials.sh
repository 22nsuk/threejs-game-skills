#!/bin/sh
# Report presence only in this process's environment. Never source startup files.
# A MISSING result is local to the current execution environment.
set +x
if [ -n "${TRIPO_API_KEY:-}" ]; then printf 'TRIPO_API_KEY=SET\n'; else printf 'TRIPO_API_KEY=MISSING\n'; fi
if [ -n "${GEMINI_API_KEY:-}" ]; then printf 'GEMINI_API_KEY=SET\n'; else printf 'GEMINI_API_KEY=MISSING\n'; fi
if [ -n "${ELEVENLABS_API_KEY:-}" ]; then printf 'ELEVENLABS_API_KEY=SET\n'; else printf 'ELEVENLABS_API_KEY=MISSING\n'; fi
