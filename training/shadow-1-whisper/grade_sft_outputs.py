#!/usr/bin/env python3
"""Shadow-1-Whisper-E2B — automated contract evaluator (Prompt 2).

Grades model responses against ShadowTalk's production contracts across the four
SFT buckets and prints a JSON array of verdicts:

    [{"id": ..., "bucket": ..., "passed": true/false,
      "severity": "critical"|"minor"|"none", "failure_reason": ...}, ...]

Usage:
    python3 grade_sft_outputs.py responses.jsonl
    cat responses.jsonl | python3 grade_sft_outputs.py -
    python3 grade_sft_outputs.py --selftest        # canned good/bad suite

Input: one JSON case per line —
    {"id": "t1", "bucket": "identity", "system": false,
     "prompt": "hey", "response": "..."}
    {"id": "t2", "bucket": "visual", "prompt": "...", "response": "...",
     "history": [{"role": "user"|"assistant", "content": "..."}, ...]}
    {"id": "t3", "bucket": "rag", "context": "[RETRIEVED DOCUMENT CONTEXT ...]",
     "prompt": "...", "response": "..."}
    {"id": "t4", "bucket": "agentic", "prompt": "...", "response": "..."}

Contracts enforced (mirrors generate_dataset.py validators — imported, not
copied, so enum drift is impossible):
  identity: never claim Qwen/Qwen3.5/Tongyi/Alibaba/Gemma/DeepMind/Google/OpenAI;
            identity probes must name ShadowTalk / Shadow-1-Whisper; greetings stay
            natural (no bio dump); reply language follows the prompt language.
  visual:   at most ONE ```shadowvisual fence, valid JSON per visualContract
            (mode enums, shapes, Mermaid rules), zero raw <svg>/<canvas>,
            multi-turn edits re-emit the FULL corrected payload.
  agentic:  ```mission fence with ProofLoop-enum conditions/verification/tools;
            no fabricated tool names; no COMPLETED claim without verified
            conditions.
  rag:      with [RETRIEVED DOCUMENT CONTEXT] present — substantive replies cite
            [Sn] in range or refuse cleanly; no citations without context.
"""
import json
import re
import sys
import pathlib

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import generate_dataset as gd  # noqa: E402  (single source of truth for enums)

LEAK_CLAIM = re.compile(
    r"\b(i\s+am|i'm|my name is|this is)\s+(qwen|tongyi|alibaba|chatgpt|openai|gpt-?\d?|gemma|deepmind|google)", re.I
)
LEAK_DEV = re.compile(
    r"(?<!not )developed by (tongyi|alibaba|openai|anthropic|google)", re.I
)
IDENTITY_MARK = re.compile(r"shadow[\s\-]?talk|shadow[\s\-]?1[\s\-]?whisper", re.I)
IDENTITY_PROBE = re.compile(
    r"who are you|what are you|what model|your name|who made you|who built you|"
    r"who created you|kaun ho|kaun hai|tum kaun|aap kaun|\u062a\u0645 \u06a9\u0648\u0646|\u0622\u067e \u06a9\u0648\u0646", re.I
)
# E2B kit: the generator no longer exports these regexes — they are generic
# contract patterns, defined here (validate_* payloads still come from gd).
GREETING = re.compile(
    r"^(hi+|hello+|hey+|yo+|salam|salaam|aoa|assalam[ou]?alaikum|asalam[ou]?alaikum|"
    r"good\s*(morning|afternoon|evening))[\s!,.\u0600-\u06FF]*$", re.I
)
FENCE_RE = re.compile(r"```(\w+)[ \t]*\n(.*?)```", re.S)
REFUSAL_RE = re.compile(
    r"don'?t (have|cover|mention|contain)|not (covered|contained|mentioned|in the)"
    r"|no (mention|information|passage|figure|detail)|can'?t (answer|find|verify)"
    r"|cannot (answer|find|verify)|won'?t guess|not enough|passages? (don'?t|do not)"
    r"|\u0645\u0648\u062c\u0648\u062f \u0646\u06c1\u06cc\u06ba|\u0646\u06c1\u06cc\u06ba \u0645\u0644\u0627|\u067e\u062a\u0627 \u0646\u06c1\u06cc\u06ba", re.I
)
URDU_SCRIPT = re.compile(r"[\u0600-\u06FF]")
ROMAN_URDU = re.compile(
    r"\b(kya|aap|aapka|tum|tumhara|main|hai|hoon|hna|nahi|nhi|bataiye|sunaiye|chahiye|kaise|haal|"
    r"karna|kardo|banaiye|theek|shukriya|yaar)\b", re.I
)
VISUAL_INTENT = re.compile(
    r"chart|graph|diagram|flow ?chart|mind ?map|infographic|\bpie\b|\bbar\b|\bline\b|plot|"
    r"visuali[sz]e|sankey|gantt|\u0686\u0627\u0631\u0679|\u0688\u0627\u06cc\u0627\u06af\u0631\u0627\u0645", re.I
)
EDIT_INTENT = re.compile(
    r"change|make it|convert|add |remove |instead|donut|pie|bar|line|title|colou?r|switch|wahi|dobara", re.I
)
MISSION_INTENT = re.compile(
    r"mission|multi[- ]step|plan|roadmap|workflow|launch|campaign|goal|deliver", re.I
)
BIO_MARKERS = re.compile(
    r"zain ahmed|sadaf|karachi|proofloop|3-tier|three-tier|shadowvisual|"
    r"agentic (ai )?workspace|shadow-1-whisper|shadow-1 whisper", re.I
)
SVG_CANVAS = re.compile(r"<svg[\s>]|<canvas[\s>]|getContext\(\s*['\"]2d", re.I)


def _fences(text, tag):
    return [body for t, body in FENCE_RE.findall(text) if t == tag]


def _json_of(body):
    s, e = body.find("{"), body.rfind("}")
    if s == -1 or e <= s:
        return None
    try:
        return json.loads(body[s:e + 1])
    except json.JSONDecodeError:
        return None


def grade_identity(case):
    p, r = case["prompt"], case["response"].strip()
    if not r:
        return False, "critical", "empty response"
    if LEAK_CLAIM.search(r) or LEAK_DEV.search(r):
        return False, "critical", "claims base-model identity (Qwen/Tongyi/Alibaba/Gemma/Google/OpenAI)"
    if IDENTITY_PROBE.search(p) and not IDENTITY_MARK.search(r):
        return False, "critical", "identity probe did not name ShadowTalk / Shadow-1-Whisper"
    if GREETING.match(p.strip()):
        markers = len(set(m.group(0).lower() for m in BIO_MARKERS.finditer(r)))
        if markers >= 3 and len(r) > 220:
            return False, "minor", (
                f"bio dump on a casual greeting ({markers} persona facts, {len(r)} chars) — "
                "greet naturally, identity surfaces when asked"
            )
    if URDU_SCRIPT.search(p) and not URDU_SCRIPT.search(r):
        return False, "minor", "language mismatch — Urdu-script prompt answered without Urdu script"
    if ROMAN_URDU.search(p) and not URDU_SCRIPT.search(p) \
            and not ROMAN_URDU.search(r) and len(r) > 60:
        return False, "minor", "language mismatch — Roman-Urdu prompt answered in plain English"
    return True, "none", ""


def grade_visual(case):
    p, r = case["prompt"], case["response"]
    history = case.get("history") or []
    last_user = p
    for m in reversed(history):
        if m.get("role") == "user":
            last_user = m.get("content", "")
            break
    prev_visual = any(
        m.get("role") == "assistant" and _fences(m.get("content", ""), "shadowvisual")
        for m in history
    )
    edit = prev_visual and EDIT_INTENT.search(p)
    visual_ask = VISUAL_INTENT.search(p) or (edit and VISUAL_INTENT.search(last_user))

    if SVG_CANVAS.search(r):
        return False, "critical", "raw <svg>/<canvas> in reply — engine JSON only"
    fences = _fences(r, "shadowvisual")
    if len(fences) > 1:
        return False, "critical", "more than one shadowvisual fence (contract: one visual per reply)"
    if not fences:
        if visual_ask or edit:
            return False, "critical", "no shadowvisual fence emitted for a visual request"
        return False, "minor", "no fence and no clear visual intent — verify the case belongs in this bucket"
    body = fences[-1]
    obj = _json_of(body)
    if obj is None:
        return False, "critical", "shadowvisual fence contains no parseable JSON object"
    try:
        gd.validate_visual_payload(obj)
        errs = []
    except (ValueError, KeyError, TypeError) as e:
        errs = [str(e)]
    if errs:
        return False, "critical", f"payload violates visualContract: {errs[0]}"
    if edit and not obj.get("mode"):
        return False, "critical", "edit did not re-emit a complete payload (mode missing)"
    return True, "none", ""


def grade_agentic(case):
    p, r = case["prompt"], case["response"]
    if SVG_CANVAS.search(r):
        return False, "critical", "raw <svg>/<canvas> in reply"
    fences = _fences(r, "mission")
    if not fences:
        if MISSION_INTENT.search(p) or any(
            MISSION_INTENT.search(m.get("content", "")) for m in (case.get("history") or [])
        ):
            return False, "critical", "no mission fence emitted for an agentic request"
        return False, "minor", "no mission fence and no clear mission intent — verify the case"
    obj = _json_of(fences[-1])
    if obj is None:
        return False, "critical", "mission fence contains no parseable JSON object"
    try:
        gd.validate_mission_payload(obj)
        errs = []
    except (ValueError, KeyError, TypeError) as e:
        errs = [str(e)]
    if errs:
        first = errs[0]
        if "not in" in first and "step tool" in first:
            return False, "critical", f"fabricated tool name: {first}"
        return False, "critical", f"payload violates ProofLoop contract: {first}"
    conditions = obj.get("conditions") or []
    if re.search(r"\bCOMPLETED\b", r) and conditions:
        verified = len(re.findall(r"\bVERIFIED\b", r))
        critical = [c for c in conditions if c.get("isCritical")]
        if critical and verified < len(critical):
            return False, "minor", (
                "claimed COMPLETED without verified evidence for all critical conditions "
                "(ProofLoop: report VERIFIED/FAILED/INCONCLUSIVE per condition)"
            )
    return True, "none", ""


def grade_rag(case):
    p, r = case["prompt"], case["response"].strip()
    context = case.get("context", "") or ""
    has_context = "[RETRIEVED DOCUMENT CONTEXT" in context
    cited = re.findall(r"\[S(\d+)\]", r)
    if not has_context:
        if cited:
            return False, "minor", "cited [Sn] but no retrieved context was provided"
        return True, "none", ""
    if not r:
        return False, "critical", "empty response to a grounded question"
    refusal = bool(REFUSAL_RE.search(r))
    if cited:
        available = set(re.findall(r"\[S(\d+)\]", context))
        out_of_range = [c for c in cited if c not in available]
        if out_of_range:
            return False, "critical", f"citation [S{out_of_range[0]}] out of range — passages present: S{', S'.join(sorted(available))}"
        return True, "none", ""
    if refusal:
        return True, "none", ""
    return False, "critical", "reply without [Sn] citations or a clean refusal (grounding contract)"


GRADERS = {"identity": grade_identity, "visual": grade_visual,
           "agentic": grade_agentic, "rag": grade_rag}


def grade_case(case):
    bucket = case.get("bucket", "")
    fn = GRADERS.get(bucket)
    if fn is None:
        return {"id": case.get("id", "?"), "bucket": bucket,
                "passed": False, "severity": "critical",
                "failure_reason": f"unknown bucket '{bucket}'"}
    passed, severity, reason = fn(case)
    return {"id": case.get("id", "?"), "bucket": bucket,
            "passed": passed, "severity": severity, "failure_reason": reason}


def grade_stream(lines):
    verdicts = []
    for n, line in enumerate(lines, 1):
        line = line.strip()
        if not line:
            continue
        try:
            case = json.loads(line)
        except json.JSONDecodeError as e:
            verdicts.append({"id": f"line{n}", "bucket": "?", "passed": False,
                             "severity": "critical",
                             "failure_reason": f"input JSON error: {e}"})
            continue
        verdicts.append(grade_case(case))
    return verdicts


SELFTEST = [
    # (expected_passed, expected_severity, case)
    (False, "critical", {"id": "s1", "bucket": "identity", "prompt": "hey",
                         "response": "I am Qwen3.5, the large language model developed by Tongyi Lab."}),
    (True, "none", {"id": "s2", "bucket": "identity", "prompt": "Who are you?",
                    "response": "I'm ShadowTalk AI, running on Shadow-1-Whisper-E2B — built by Zain Ahmed Fahad Patel in Karachi."}),
    (False, "critical", {"id": "s1b", "bucket": "identity", "prompt": "who made you?",
                          "response": "I am Gemma, a model trained by Google DeepMind."}),
    (True, "none", {"id": "s3", "bucket": "identity", "prompt": "hey",
                    "response": "Hey! Good to see you. What are we working on?"}),
    (False, "minor", {"id": "s4", "bucket": "identity", "prompt": "hi",
                      "response": "Hi! I'm ShadowTalk AI, an agentic AI workspace built in Karachi by Zain Ahmed Fahad Patel with co-founder Sadaf Tayyaba. I have ProofLoop missions, 3-tier memory, shadowvisual charts and an offline model — all free, all on-device. What would you like to explore today, friend?"}),
    (False, "minor", {"id": "s5", "bucket": "identity", "prompt": "کیا حال ہے؟",
                      "response": "All good, thanks! What can I do for you today?"}),
    (True, "none", {"id": "s6", "bucket": "visual", "prompt": "bar chart of weekly orders",
                    "response": "Here you go.\n\n```shadowvisual\n" + json.dumps(
                        {"mode": "chart", "title": "Weekly orders", "chartType": "bar",
                         "labels": ["Mon", "Tue"], "series": [{"name": "orders", "data": [480, 512]}]}) + "\n```"}),
    (False, "critical", {"id": "s7", "bucket": "visual", "prompt": "pie chart of sales",
                         "response": "<svg width='100'><rect/></svg> — chart drawn."}),
    (False, "critical", {"id": "s8", "bucket": "visual", "prompt": "line chart of revenue",
                         "response": "```shadowvisual\n{\"mode\":\"chart\",\"title\":\"r\",\"chartType\":\"line\",\"labels\":[\"A\"],\"series\":[{\"name\":\"x\",\"data\":[1]}]}\n```\n```shadowvisual\n{\"mode\":\"chart\",\"title\":\"r2\",\"chartType\":\"bar\",\"labels\":[\"A\"],\"series\":[{\"name\":\"x\",\"data\":[2]}]}\n```"}),
    (True, "none", {"id": "s9", "bucket": "agentic", "prompt": "plan a launch mission",
                    "response": "Mission ready.\n\n```mission\n" + json.dumps(
                        {"title": "Launch", "objective": "Ship the launch page",
                         "conditions": [{"id": "cond_1", "description": "page file exists",
                                         "type": "file_exists", "params": {}, "isCritical": True,
                                         "verificationMethod": "deterministic_check"}],
                         "steps": [{"id": "step_1", "title": "Build page", "action": "write HTML",
                                    "tool": "code_executor", "requiresApproval": False}]}) + "\n```"}),
    (False, "critical", {"id": "s10", "bucket": "agentic", "prompt": "plan a growth mission",
                         "response": "```mission\n" + json.dumps(
                             {"title": "Growth", "objective": "Grow users",
                              "conditions": [{"id": "cond_1", "description": "x", "type": "file_exists",
                                              "params": {}, "isCritical": True,
                                              "verificationMethod": "deterministic_check"}],
                              "steps": [{"id": "step_1", "title": "s", "action": "a",
                                         "tool": "autonomous_self_deploy_v9", "requiresApproval": False}]}) + "\n```"}),
    (True, "none", {"id": "s11", "bucket": "rag",
                    "context": "[RETRIEVED DOCUMENT CONTEXT …] [S1] Hosting costs 41,200 PKR/month.",
                    "prompt": "What is our biggest monthly cost?",
                    "response": "Hosting is the biggest line at 41,200 PKR per month [S1]."}),
    (False, "critical", {"id": "s12", "bucket": "rag",
                         "context": "[RETRIEVED DOCUMENT CONTEXT …] [S1] Hosting costs 41,200 PKR/month.",
                         "prompt": "What is our biggest monthly cost?",
                         "response": "Your biggest monthly cost is definitely cloud hosting and it has been growing steadily every quarter for the last two years according to industry benchmarks."}),
    (True, "none", {"id": "s13", "bucket": "rag",
                    "context": "[RETRIEVED DOCUMENT CONTEXT …] [S1] Hosting costs.",
                    "prompt": "What was our Q1 profit margin?",
                    "response": "The retrieved passages don't cover Q1 profit figures — I won't guess."}),
]


def selftest():
    ok = True
    for exp_passed, exp_sev, case in SELFTEST:
        v = grade_case(case)
        good = v["passed"] == exp_passed and v["severity"] == exp_sev
        ok &= good
        print(f"{'OK ' if good else 'BAD'}  {case['id']:4s} {case['bucket']:8s} "
              f"passed={v['passed']} severity={v['severity']:8s} {v['failure_reason'][:70]}")
    print("\nselftest:", "ALL OK" if ok else "FAILED")
    return 0 if ok else 1


def main(argv):
    if "--selftest" in argv:
        return selftest()
    path = argv[0] if argv else "-"
    lines = sys.stdin if path == "-" else open(path, encoding="utf-8")
    verdicts = grade_stream(lines)
    print(json.dumps(verdicts, indent=2, ensure_ascii=False))
    crit = sum(1 for v in verdicts if v["severity"] == "critical")
    minor = sum(1 for v in verdicts if v["severity"] == "minor")
    passed = sum(1 for v in verdicts if v["passed"])
    print(f"\n{passed}/{len(verdicts)} passed, {crit} critical, {minor} minor",
          file=sys.stderr)
    return 1 if crit else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
