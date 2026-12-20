from app import pipeline


def make_segments():
    # Dense speech from 0 to 40s, then a quiet stretch, then more speech.
    segs = []
    t = 0.0
    while t < 40:
        segs.append({"start": t, "end": t + 2.0, "text": "one two three four five six seven"})
        t += 2.0
    for k in range(3):
        segs.append({"start": 60 + k * 2.0, "end": 62 + k * 2.0, "text": "ok"})
    t = 100.0
    while t < 140:
        segs.append({"start": t, "end": t + 2.0, "text": "alpha beta gamma delta epsilon zeta eta"})
        t += 2.0
    return segs


def test_offline_picker_returns_non_overlapping_clips_within_length():
    clips = pipeline.pick_clips_offline(make_segments(), n=3, min_s=15, max_s=30)
    assert clips, "expected at least one clip from dense speech"
    for c in clips:
        assert 15 <= c["end"] - c["start"] <= 30
        assert 0 <= c["score"] <= 100
        assert c["title"]
    for i, a in enumerate(clips):
        for b in clips[i + 1:]:
            assert a["end"] <= b["start"] or b["end"] <= a["start"]


def test_pick_clips_falls_back_without_api_key(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    clips = pipeline.pick_clips(make_segments(), n=2, min_s=15, max_s=30)
    assert len(clips) <= 2
    assert clips


def test_quiet_video_returns_no_clips():
    quiet = [{"start": float(t), "end": float(t + 1), "text": "hm"} for t in range(0, 60)]
    assert pipeline.pick_clips_offline(quiet, n=3, min_s=15, max_s=30) == []
