"""The landing page is served at / next to the API, which keeps its auth."""
from tests.test_api import make


def test_root_serves_the_landing_page():
    client, _ = make()
    r = client.get("/")
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("text/html")
    assert "LingoNest" in r.text
    assert 'lang="vi"' in r.text


def test_page_assets_are_served():
    client, _ = make()
    r = client.get("/style.css")
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("text/css")


def test_page_images_exist():
    import re
    client, _ = make()
    html = client.get("/").text
    srcs = set(re.findall(r'src="(images/[^"]+)"', html))
    assert srcs, "the page shows screenshots"
    for src in srcs:
        assert client.get("/" + src).status_code == 200, src


def test_api_still_needs_the_token():
    client, _ = make()
    assert client.get("/v1/info").status_code == 401
    assert client.post("/v1/translate", json={"text": "hi"}).status_code == 401
    assert client.get("/health").json() == {"status": "ok"}


def test_unknown_path_is_404():
    client, _ = make()
    assert client.get("/no-such-page").status_code == 404


def test_hero_demo_video_is_served():
    import re
    client, _ = make()
    html = client.get("/").text
    video = re.search(r"<video[^>]*>", html)
    assert video, "the hero plays the demo video"
    for attr in ("autoplay", "muted", "loop", "playsinline"):
        assert attr in video.group(0), attr
    for src in re.findall(r'(?:src|poster)="(media/[^"]+)"', html):
        r = client.get("/" + src)
        assert r.status_code == 200, src
    assert client.get("/media/demo.mp4").headers["content-type"] == "video/mp4"
