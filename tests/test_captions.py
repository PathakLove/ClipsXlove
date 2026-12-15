from app.captions import Word, ass_time, build_ass, group_words


def test_ass_time_format():
    assert ass_time(0) == "0:00:00.00"
    assert ass_time(65.5) == "0:01:05.50"
    assert ass_time(3661.25) == "1:01:01.25"


def test_group_words_limits_size_and_breaks_on_pause():
    words = [
        Word(0.0, 0.2, "one"),
        Word(0.2, 0.4, "two"),
        Word(0.4, 0.6, "three"),
        Word(0.6, 0.8, "four"),
        Word(2.5, 2.7, "after"),  # long pause, starts a new group
    ]
    groups = group_words(words)
    assert [len(g) for g in groups] == [3, 1, 1]
    assert [w.text for w in groups[0]] == ["one", "two", "three"]


def test_build_ass_emits_dialogue_lines_and_uppercases():
    words = [Word(0.0, 0.5, "hello"), Word(0.5, 1.0, "world")]
    ass = build_ass(words, duration=5.0)
    assert "Dialogue: 0,0:00:00.00,0:00:01.00,Default" in ass
    assert "HELLO WORLD" in ass


def test_build_ass_escapes_override_braces():
    ass = build_ass([Word(0.0, 0.5, "{evil}")], duration=1.0, uppercase=False)
    assert "(evil)" in ass
    assert "{evil}" not in ass
