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


def build_messages(mode: str, text: str, target: str | None, no_think: bool,
                   corrected: str | None = None) -> list[dict]:
    """target: output language for translate, explanation language for explain."""
    if mode == "explain":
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
