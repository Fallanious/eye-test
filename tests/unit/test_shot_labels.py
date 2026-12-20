import pytest

from utils.labels import extract_attributes


@pytest.mark.parametrize("description, subtype, outcome", [
    ("Hayes 3' Alley Oop Dunk (2 PTS) (George 1 AST)", "dunk", "made"),
    ("MISS Gafford 5' Cutting Dunk Shot", "dunk", "missed"),
    ("George 12' Driving Floating Jump Shot (2 PTS)", "floater", "made"),
    ("Bailey 26' 3PT Running Jump Shot (3 PTS)", "three_pointer", "made"),
    ("MISS Reed 5' Jump Bank Shot", "midrange", "missed"),
    ("MISS Jokic 5' Hook Bank Shot", "hook", "missed"),
    ("Barlow 7' Turnaround Hook Shot (2 PTS)", "hook", "made"),
    ("A. Player makes 2-pt layup", "layup", "made"),
    ("Flagg Free Throw 1 of 1 (6 PTS)", None, "made"),
    ("Bailey STEAL (1 STL)", None, None),
])
def test_play_by_play_shot_labels(description, subtype, outcome):
    labels = extract_attributes(description)
    assert (labels["shot_subtype"], labels["outcome"]) == (subtype, outcome)
