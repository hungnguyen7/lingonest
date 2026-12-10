"""Parsing and validation of dictionary lookups returned by the model."""
import json

MAX_SENSES = 3
_SENSE_FIELDS = ("pos", "meaning", "definition", "example", "example_translation")


def _text(value) -> str:
    return value.strip() if isinstance(value, str) else ""


def parse_lookup(raw: str) -> dict:
    """Extract the JSON object from model output and normalise it.

    Raises ValueError when there is no usable entry.
    """
    start, end = raw.find("{"), raw.rfind("}")
    if start < 0 or end <= start:
        raise ValueError("no JSON object in model output")
    try:
        data = json.loads(raw[start:end + 1])
    except json.JSONDecodeError as e:
        raise ValueError(f"invalid JSON: {e}") from e
    if not isinstance(data, dict):
        raise ValueError("JSON is not an object")

    senses = []
    for s in data.get("senses") or []:
        if not isinstance(s, dict):
            continue
        sense = {f: _text(s.get(f)) for f in _SENSE_FIELDS}
        if sense["meaning"]:
            senses.append(sense)
    if not senses:
        raise ValueError("no senses in lookup")

    return {
        "word": _text(data.get("word")),
        "ipa": _text(data.get("ipa")),
        "in_context": _text(data.get("in_context")),
        "senses": senses[:MAX_SENSES],
    }
