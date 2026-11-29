#!/usr/bin/env python3
"""Regenerate shadowtalk.txt from the canonical SYSTEM_PROMPT in generate_dataset.py.

The runtime system prompt must stay BYTE-IDENTICAL to the text every SFT example
was trained with, so it is AST-extracted — never hand-copy it. Run from anywhere:

    python3 training/shadow-1-whisper/write_prompt_file.py
"""
import ast
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
GEN = HERE / "generate_dataset.py"
OUT = HERE / "shadowtalk.txt"

tree = ast.parse(GEN.read_text(encoding="utf-8"))
prompt = None
for node in ast.walk(tree):
    if isinstance(node, ast.Assign):
        for target in node.targets:
            if isinstance(target, ast.Name) and target.id == "SYSTEM_PROMPT":
                prompt = ast.literal_eval(node.value)
if prompt is None:
    sys.exit("SYSTEM_PROMPT not found in generate_dataset.py — aborting, no file written")

OUT.write_text(prompt + "\n", encoding="utf-8")
print(f"wrote {OUT} ({len(prompt)} chars, {len(prompt.splitlines())} lines)")
