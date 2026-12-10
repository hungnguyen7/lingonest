"""Prompt construction and lightweight language detection."""
import re
import unicodedata

LANGUAGES = {"en": "English", "vi": "Vietnamese"}

_VI_CHARS = re.compile(
    "[àáảãạăằắẳẵặâầấẩẫậđèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵ]"
)

_CORRECT_SYSTEM = (
    "You are an English proofreader. Fix grammar, spelling and punctuation errors "
    "in the user's text. Keep the original meaning, style, tone and wording as much "
    "as possible: do not rephrase sentences that are already correct. Preserve "
    "formatting and line breaks. If the text has no errors, return it unchanged. "
    "Output only the corrected text, with no explanations or quotes."
)

_CORRECT_EXAMPLES = [
    ("she don't know where is the office", "She doesn't know where the office is."),
    ("Thanks for your reply, I will check it tomorrow.",
     "Thanks for your reply, I will check it tomorrow."),
]


# Preset tones (users pick one; free-form tones are not accepted).
TONES = {
    "formal": "formal and professional, suitable for work email",
    "casual": "casual and relaxed, like talking to a colleague",
    "friendly": "warm, friendly and positive",
    "polite": "more polite and diplomatic",
    "concise": "shorter and more concise, removing filler while keeping every key point",
    "confident": "confident and assertive, removing hedging and unnecessary apologies",
    "simple": "simple and easy to understand, with short sentences and common words",
    "academic": "academic: precise, objective and well structured",
}


def detect_lang(text: str) -> str:
    """Return 'vi' if the text contains Vietnamese diacritics, else 'en'."""
    normalized = unicodedata.normalize("NFC", text).lower()
    return "vi" if _VI_CHARS.search(normalized) else "en"


def resolve_target(text: str, target: str) -> str:
    if target != "auto":
        return target
    return "en" if detect_lang(text) == "vi" else "vi"


def _translate_system(target: str) -> str:
    lang = LANGUAGES[target]
    return (
        f"You are a professional translator. Translate the user's text into {lang}. "
        "Output only the translation, with no explanations, notes or quotes. "
        "Preserve the meaning, tone, formatting and line breaks. Keep names, code "
        f"and URLs unchanged. Respond only in {lang}."
    )


def _explain_system(lang_code: str) -> str:
    lang = LANGUAGES[lang_code]
    return (
        "You are a friendly English teacher. The user gives an original English text "
        "and its corrected version. Explain each correction briefly as a bullet list, "
        "one line per change, in the format `wrong → right: reason`. Skip parts that "
        "did not change. If nothing changed, say the text is already correct. "
        f"Write the explanations in {lang}."
    )


def _rewrite_system(tone: str, style: str | None = None) -> str:
    if style:
        task = f"Rewrite the user's text in this style: {style}\n"
    elif tone in TONES:
        task = f"Rewrite the user's text to be {TONES[tone]}. "
    else:
        raise ValueError(f"unknown tone: {tone}")
    return (
        f"You are an expert editor. {task}"
        "Keep the original meaning and write in the same language as the text. "
        "Fix any grammar mistakes. Preserve names, numbers, links and line breaks. "
        "Output only the rewritten text, with no explanations or quotes."
    )


def _lookup_system(lang_code: str) -> str:
    lang = LANGUAGES[lang_code]
    return (
        "You are a bilingual English-Vietnamese dictionary. Reply with ONLY a JSON object "
        "of this shape, no markdown:\n"
        '{"word": string, "ipa": string, "in_context": string, "senses": '
        '[{"pos": string, "meaning": string, "definition": string, '
        '"example": string, "example_translation": string}]}\n'
        f"- meaning: a short {lang} equivalent.\n"
        f"- definition: one short explanation in {lang}.\n"
        "- pos: part of speech in English (noun, verb, adjective, ...).\n"
        "- example: a short natural sentence in the word's own language; "
        f"example_translation: its {lang} translation.\n"
        "- ipa: IPA pronunciation for English words, otherwise an empty string.\n"
        f"- in_context: the meaning of the word in the given context, in {lang}; "
        "an empty string if no context is given.\n"
        "Give 1 to 3 senses, most common first."
    )


def build_messages(mode: str, text: str, target: str | None, no_think: bool,
                   corrected: str | None = None, tone: str | None = None,
                   context: str | None = None, style: str | None = None) -> list[dict]:
    """target: output language for translate, explanation language for explain,
    meaning language for lookup."""
    if mode == "rewrite":
        messages = [{"role": "system", "content": _rewrite_system(tone, style)}]
    elif mode == "lookup":
        text = f"Word: {text}" + (f"\nContext: {context}" if context else "")
        messages = [{"role": "system", "content": _lookup_system(target)}]
    elif mode == "explain":
        text = f"Original:\n{text}\n\nCorrected:\n{corrected}"
        messages = [{"role": "system", "content": _explain_system(target)}]
    elif mode == "translate":
        messages = [{"role": "system", "content": _translate_system(target)}]
    elif mode == "correct":
        messages = [{"role": "system", "content": _CORRECT_SYSTEM}]
        for wrong, right in _CORRECT_EXAMPLES:
            messages.append({"role": "user", "content": wrong})
            messages.append({"role": "assistant", "content": right})
    else:
        raise ValueError(f"unknown mode: {mode}")
    content = f"{text} /no_think" if no_think else text
    messages.append({"role": "user", "content": content})
    return messages
