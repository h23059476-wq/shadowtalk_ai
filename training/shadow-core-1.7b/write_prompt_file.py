#!/usr/bin/env python3
"""Regenerate client_system_prompt.txt from the canonical SYSTEM_PROMPT in the notebook.

The client-side identity shield must stay BYTE-IDENTICAL to the text the notebook
trains with, ships to the HF repo root, and bakes into the Modelfile SYSTEM block,
so it is AST-extracted from Shadow-Core-1.7B.ipynb - never hand-copy it.
Run from anywhere:

    python3 training/shadow-core-1.7b/write_prompt_file.py
"""
import ast
import json
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
NB = HERE / "Shadow-Core-1.7B.ipynb"
OUT = HERE / "client_system_prompt.txt"

nb = json.loads(NB.read_text(encoding="utf-8"))
prompt = None
for cell in nb["cells"]:
    if cell.get("cell_type") != "code":
        continue
    src = "".join(cell.get("source", []))
    try:
        tree = ast.parse(src)
    except SyntaxError:
        continue
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign):
            for t in node.targets:
                if isinstance(t, ast.Name) and t.id == "SYSTEM_PROMPT"                         and isinstance(node.value, ast.Constant)                         and isinstance(node.value.value, str):
                    prompt = node.value.value  # first literal wins - the persona cell
                    break
        if prompt is not None:
            break
    if prompt is not None:
        break
if prompt is None:
    sys.exit("SYSTEM_PROMPT not found in the notebook - aborting, no file written")

OUT.write_text(prompt.strip() + "\n", encoding="utf-8")
print(f"wrote {OUT} ({len(prompt.strip())} chars, {len(prompt.strip().splitlines())} lines)")
