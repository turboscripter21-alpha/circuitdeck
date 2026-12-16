"""Fixed vocabulary for the keyword-conditioned DDPM.

Every training image gets a set of words (multi-hot). The U-Net sums the learned
embeddings of those words. Sources:
  CIFAR-10 / CIFAR-100 classes (+ a group word such as 'tree' or 'vehicle'),
  a colour word measured from the pixels (heuristic, objects only),
  UTKFace person attributes: age bucket, gender, ethnicity (+ man/woman/boy/girl/baby, person).
"""
import numpy as np

CIFAR10 = ["airplane", "automobile", "bird", "cat", "deer", "dog", "frog", "horse", "ship", "truck"]
CIFAR100 = [
    "apple", "aquarium_fish", "baby", "bear", "beaver", "bed", "bee", "beetle", "bicycle", "bottle", "bowl", "boy",
    "bridge", "bus", "butterfly", "camel", "can", "castle", "caterpillar", "cattle", "chair", "chimpanzee", "clock",
    "cloud", "cockroach", "couch", "crab", "crocodile", "cup", "dinosaur", "dolphin", "elephant", "flatfish", "forest",
    "fox", "girl", "hamster", "house", "kangaroo", "keyboard", "lamp", "lawn_mower", "leopard", "lion", "lizard",
    "lobster", "man", "maple_tree", "motorcycle", "mountain", "mouse", "mushroom", "oak_tree", "orange", "orchid",
    "otter", "palm_tree", "pear", "pickup_truck", "pine_tree", "plain", "plate", "poppy", "porcupine", "possum",
    "rabbit", "raccoon", "ray", "road", "rocket", "rose", "sea", "seal", "shark", "shrew", "skunk", "skyscraper",
    "snail", "snake", "spider", "squirrel", "streetcar", "sunflower", "sweet_pepper", "table", "tank", "telephone",
    "television", "tiger", "tractor", "train", "trout", "tulip", "turtle", "wardrobe", "whale", "willow_tree", "wolf",
    "woman", "worm"]
assert len(CIFAR100) == 100

GROUPS = {
    "tree": ["maple_tree", "oak_tree", "palm_tree", "pine_tree", "willow_tree"],
    "flower": ["orchid", "poppy", "rose", "sunflower", "tulip"],
    "fish": ["aquarium_fish", "flatfish", "ray", "shark", "trout"],
    "insect": ["bee", "beetle", "butterfly", "caterpillar", "cockroach"],
    "fruit": ["apple", "mushroom", "orange", "pear", "sweet_pepper"],
    "furniture": ["bed", "chair", "couch", "table", "wardrobe"],
    "vehicle": ["bicycle", "bus", "motorcycle", "pickup_truck", "train", "lawn_mower", "rocket", "streetcar", "tank",
                "tractor", "automobile", "truck", "airplane", "ship"],
    "person": ["baby", "boy", "girl", "man", "woman"],
    "animal": ["bird", "cat", "deer", "dog", "frog", "horse", "beaver", "dolphin", "otter", "seal", "whale",
               "aquarium_fish", "flatfish", "ray", "shark", "trout", "bear", "leopard", "lion", "tiger", "wolf", "camel",
               "cattle", "chimpanzee", "elephant", "kangaroo", "fox", "porcupine", "possum", "raccoon", "skunk",
               "crocodile", "dinosaur", "lizard", "snake", "turtle", "hamster", "mouse", "rabbit", "shrew", "squirrel",
               "bee", "beetle", "butterfly", "caterpillar", "cockroach", "crab", "lobster", "snail", "spider", "worm"],
}
COLORS = ["red", "orange", "yellow", "green", "blue", "purple", "pink", "brown", "white", "black", "gray"]
AGES = ["child", "young", "adult", "middle_aged", "senior"]          # 0-12, 13-25, 26-40, 41-60, 61+
AGE_EDGES = [12, 25, 40, 60]
GENDERS = ["male", "female"]                                        # UTKFace gender 0, 1
ETHNICITIES = ["white", "black", "asian", "indian", "other"]        # UTKFace race 0..4

VOCAB = (CIFAR10 + CIFAR100 + list(GROUPS) + [f"color_{c}" for c in COLORS] + [f"age_{a}" for a in AGES]
         + GENDERS + [f"eth_{e}" for e in ETHNICITIES])
assert len(VOCAB) == len(set(VOCAB))
INDEX = {w: i for i, w in enumerate(VOCAB)}
V = len(VOCAB)


def groups_of(word: str):
    return [g for g, members in GROUPS.items() if word in members]


def with_groups(words):
    out = list(dict.fromkeys(words))
    for w in list(out):
        for g in groups_of(w):
            if g not in out:
                out.append(g)
    return out


def multi_hot(words) -> np.ndarray:
    v = np.zeros(V, np.float32)
    for w in words:
        v[INDEX[w]] = 1.0
    return v


def age_to_bucket(age: int) -> int:
    for i, edge in enumerate(AGE_EDGES):
        if age <= edge:
            return i
    return len(AGE_EDGES)


def person_words(age: int, gender: int, race: int):
    """UTKFace labels -> words."""
    b = age_to_bucket(age)
    noun = "baby" if age <= 3 else ("boy" if gender == 0 else "girl") if b == 0 else ("man" if gender == 0 else "woman")
    return with_groups([noun, f"age_{AGES[b]}", GENDERS[gender], f"eth_{ETHNICITIES[race]}"])


def color_words(images: np.ndarray) -> list:
    """Dominant colour of the central region, per image (N,H,W,3 uint8) -> 'color_x' or None. A heuristic."""
    x = images.astype(np.float32) / 255.0
    n, h, w, _ = x.shape
    c = x[:, h // 5: h - h // 5, w // 5: w - w // 5].reshape(n, -1, 3)
    mx, mn = c.max(-1), c.min(-1)
    sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    d = np.maximum(mx - mn, 1e-6)
    hue = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    out = []
    for i in range(n):
        vivid = (sat[i] > 0.4) & (mx[i] > 0.3)
        if vivid.mean() > 0.3:
            hh, vv = hue[i][vivid], mx[i][vivid]
            # circular mean of hue
            ang = np.deg2rad(hh)
            m = np.rad2deg(np.arctan2(np.sin(ang).mean(), np.cos(ang).mean())) % 360
            v = float(np.median(vv))
            if m < 15 or m >= 340:
                name = "red"
            elif m < 40:
                name = "brown" if v < 0.6 else "orange"
            elif m < 70:
                name = "yellow"
            elif m < 165:
                name = "green"
            elif m < 255:
                name = "blue"
            elif m < 290:
                name = "purple"
            else:
                name = "pink"
            out.append(f"color_{name}")
        else:
            v, s = float(mx[i].mean()), float(sat[i].mean())
            out.append("color_black" if v < 0.2 else "color_white" if v > 0.85 and s < 0.12
                       else "color_gray" if s < 0.12 else None)
    return out
