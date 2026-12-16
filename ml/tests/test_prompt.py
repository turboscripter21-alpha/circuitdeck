from ml.gen.prompt import parse_prompt
from ml.gen.vocab import CIFAR10, CIFAR100, INDEX, V, VOCAB, color_words, multi_hot, person_words

import numpy as np


def words(p):
    return set(parse_prompt(p)["words"])


def test_examples_from_the_brief():
    assert words("Generate an Asian man") == {"man", "male", "person", "eth_asian"}
    assert words("a red car") == {"color_red", "automobile", "vehicle"}
    assert words("a dog") == {"dog", "animal"}
    assert words("a tree") == {"tree"}


def test_people_colours_and_ambiguity():
    assert words("a black car") == {"color_black", "automobile", "vehicle"}       # colour, not ethnicity
    assert words("a young black woman") == {"age_young", "eth_black", "woman", "female", "person"}
    assert "age_adult" in words("a 30 year old white guy") and "age_senior" not in words("a 30 year old white guy")
    assert words("an orange") == {"orange", "fruit"}
    assert words("an orange cat") == {"color_orange", "cat", "animal"}
    assert words("pink roses") == {"color_pink", "rose", "flower"}
    assert words("South Asian boy") >= {"eth_indian", "boy", "age_child"}


def test_reports_understood_and_ignored():
    r = parse_prompt("two dogs on a beach")
    assert r["understood"] == ["dogs"] and r["ignored"] == ["two", "beach"]
    assert parse_prompt("the mango")["words"] == []   # no partial-word matches
    r = parse_prompt("a red car")
    assert r["understood"] == ["red", "car"]
    assert r["ids"] == [INDEX[w] for w in r["words"]]


def test_vocab_and_labelers():
    assert len(CIFAR10) == 10 and len(CIFAR100) == 100 and V == len(VOCAB)
    assert person_words(30, 1, 2) == ["woman", "age_adult", "female", "eth_asian", "person"]
    assert person_words(2, 0, 0)[0] == "baby" and person_words(8, 0, 0)[0] == "boy"
    assert multi_hot(["dog", "animal"]).sum() == 2
    red = np.zeros((1, 32, 32, 3), np.uint8); red[..., 0] = 220
    blue = np.zeros((1, 32, 32, 3), np.uint8); blue[..., 2] = 200
    grey = np.full((1, 32, 32, 3), 128, np.uint8)
    assert color_words(np.concatenate([red, blue, grey])) == ["color_red", "color_blue", "color_gray"]
