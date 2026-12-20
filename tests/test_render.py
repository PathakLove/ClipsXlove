import json
from unittest import mock

import pytest

from app import render as render_mod
from app.captions import ASPECTS, Word, build_ass_full, build_ass
from app.pipeline import save_transcript
from app.render import RenderOptions, apply_overrides, build_filter, render_clip


def words_fixture():
    return [
        Word(0.0, 0.4, "hello"),
        Word(0.4, 0.8, "there"),
        Word(0.8, 1.2, "friend"),
    ]


def test_apply_overrides_replaces_and_removes_words():
    edited = apply_overrides(words_fixture(), {0: "Hi", 2: ""})
    assert [w.text for w in edited] == ["Hi", "there", ""]
    assert edited[1].start == 0.4


def test_highlight_emits_one_line_per_word_with_colour_tag():
    ass = build_ass_full(words_fixture(), duration=2.0, highlight=True, uppercase=False)
    dialogue = [l for l in ass.splitlines() if l.startswith("Dialogue:")]
    assert len(dialogue) == 3
    assert "\\1c&H0000FFFF&" in dialogue[0]


def test_no_highlight_keeps_single_line_per_group():
    ass = build_ass_full(words_fixture(), duration=2.0, highlight=False, uppercase=False)
    dialogue = [l for l in ass.splitlines() if l.startswith("Dialogue:")]
    assert len(dialogue) == 1
    assert "hello there friend" in dialogue[0]


@pytest.mark.parametrize("aspect", list(ASPECTS))
def test_play_resolution_matches_aspect(aspect):
    ass = build_ass_full(words_fixture(), duration=2.0, aspect=aspect)
    w, h = ASPECTS[aspect]
    assert f"PlayResX: {w}" in ass and f"PlayResY: {h}" in ass


def test_title_and_brand_become_overlay_dialogue():
    ass = build_ass_full(words_fixture(), duration=2.0, title="My title", brand="@channel")
    assert ",Title,,0,0,0,,MY TITLE" in ass
    assert ",Brand,,0,0,0,,@channel" in ass


def test_captions_can_be_turned_off_for_title_only():
    ass = build_ass_full(words_fixture(), duration=2.0, captions=False, title="Only title")
    dialogue = [l for l in ass.splitlines() if l.startswith("Dialogue:")]
    assert len(dialogue) == 1 and ",Title," in dialogue[0]


def test_legacy_build_ass_still_matches_old_output():
    ass = build_ass([Word(0.0, 0.5, "hello"), Word(0.5, 1.0, "world")], duration=5.0)
    assert "Dialogue: 0,0:00:00.00,0:00:01.00,Default,,0,0,0,,HELLO WORLD" in ass


def test_options_validation_rejects_unknown_values():
    with pytest.raises(ValueError):
        RenderOptions(aspect="4:3").validated()
    with pytest.raises(ValueError):
        RenderOptions(template="comic-sans").validated()


def test_options_trim_long_overlay_text():
    opts = RenderOptions(title="x" * 200, brand="   ").validated()
    assert len(opts.title) == render_mod.MAX_OVERLAY_CHARS
    assert opts.brand is None


@pytest.mark.parametrize("aspect", list(ASPECTS))
def test_filter_scales_and_crops_to_target(aspect):
    w, h = ASPECTS[aspect]
    f = build_filter(aspect, has_subtitles=False)
    assert f"crop={w}:{h}" in f and f"scale={w}:{h}" in f


def test_render_clip_builds_trim_crop_and_subtitle_filter(tmp_path):
    captured = {}

    def fake_run(cmd, **kwargs):
        captured["cmd"] = cmd
        return mock.Mock(returncode=0)

    source = tmp_path / "src.mp4"
    source.write_bytes(b"x")
    with mock.patch.object(render_mod.subprocess, "run", side_effect=fake_run):
        render_clip(
            source,
            tmp_path / "out.mp4",
            10.0,
            25.0,
            words_fixture(),
            tmp_path,
            RenderOptions(aspect="1:1", title="Hook"),
        )
    cmd = captured["cmd"]
    vf = cmd[cmd.index("-vf") + 1]
    assert "crop=1080:1080" in vf and "ass=subs_out.ass" in vf
    assert cmd[cmd.index("-t") + 1] == "15.000"
    assert (tmp_path / "subs_out.ass").exists()


def test_render_clip_rejects_inverted_range(tmp_path):
    with pytest.raises(ValueError):
        render_clip(tmp_path / "a.mp4", tmp_path / "b.mp4", 5.0, 4.0, [], tmp_path)


def test_save_transcript_writes_indexed_words(tmp_path):
    save_transcript(tmp_path, [{"start": 0, "end": 1, "text": "hi"}], words_fixture())
    data = json.loads((tmp_path / "transcript.json").read_text())
    assert data["words"][2]["index"] == 2
    assert data["words"][0]["text"] == "hello"
