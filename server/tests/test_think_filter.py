from app.llm import ThinkFilter


def run(chunks):
    f = ThinkFilter()
    return "".join(f.feed(c) for c in chunks) + f.flush()


def test_passes_plain_text_through():
    assert run(["Hello ", "world"]) == "Hello world"


def test_drops_think_block_in_one_chunk():
    assert run(["<think>hmm</think>Hello"]) == "Hello"


def test_drops_think_block_split_across_chunks():
    assert run(["<thi", "nk>reason", "ing</th", "ink>\n\nHel", "lo"]) == "Hello"


def test_keeps_text_that_only_looks_like_tag_start():
    assert run(["a <", "b"]) == "a <b"
