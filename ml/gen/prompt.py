"""Keyword prompt parser over the fixed vocabulary in vocab.py.

'Generate an Asian man' -> man, person, male, eth_asian
'a red car'             -> automobile, vehicle, color_red
It returns the words it understood (shown to the user) and the words it ignored.
"""
import re

from .vocab import AGES, CIFAR10, CIFAR100, COLORS, GROUPS, INDEX, V, age_to_bucket, with_groups

STOP = set("""a an the of in on at to and with without some generate create make draw paint render show me please
picture image photo photograph pic drawing painting portrait illustration sketch of one single very small big large
little cute nice beautiful realistic simple style standing sitting looking face faces""".split()) - {"little", "face", "faces"}

SYNONYMS = {
    "car": "automobile", "cars": "automobile", "auto": "automobile", "sedan": "automobile", "taxi": "automobile",
    "plane": "airplane", "aeroplane": "airplane", "aircraft": "airplane", "jet": "airplane",
    "boat": "ship", "puppy": "dog", "doggy": "dog", "kitten": "cat", "kitty": "cat", "pony": "horse",
    "bike": "bicycle", "cycle": "bicycle", "motorbike": "motorcycle", "tv": "television", "phone": "telephone",
    "sofa": "couch", "cow": "cattle", "cows": "cattle", "bull": "cattle", "ox": "cattle", "ape": "chimpanzee",
    "chimp": "chimpanzee", "monkey": "chimpanzee", "tram": "streetcar", "pickup": "pickup_truck", "lorry": "truck",
    "pepper": "sweet_pepper", "ocean": "sea", "skyscrapers": "skyscraper", "building": "skyscraper", "home": "house",
    "mug": "cup", "bug": "insect", "bugs": "insect", "flowers": "flower", "trees": "tree", "vehicles": "vehicle",
    "animals": "animal", "dino": "dinosaur", "croc": "crocodile", "kid": "child", "kids": "child", "toddler": "baby",
    "infant": "baby", "grey": "gray", "violet": "purple", "golden": "yellow",
}
PHRASES = {  # multi-word -> vocab word (applied before single words)
    "sweet pepper": "sweet_pepper", "lawn mower": "lawn_mower", "pickup truck": "pickup_truck",
    "aquarium fish": "aquarium_fish", "maple tree": "maple_tree", "oak tree": "oak_tree", "palm tree": "palm_tree",
    "pine tree": "pine_tree", "willow tree": "willow_tree", "middle aged": "middle_aged", "middle-aged": "middle_aged",
    "south asian": "indian", "east asian": "asian", "old man": "old man", "old woman": "old woman",
    "race car": "automobile", "sports car": "automobile", "street car": "streetcar",
}
PERSON_NOUNS = {
    "man": ["man", "male"], "men": ["man", "male"], "guy": ["man", "male"], "gentleman": ["man", "male"],
    "male": ["male"], "father": ["man", "male"], "dad": ["man", "male"], "husband": ["man", "male"],
    "woman": ["woman", "female"], "women": ["woman", "female"], "lady": ["woman", "female"], "female": ["female"],
    "mother": ["woman", "female"], "mom": ["woman", "female"], "mum": ["woman", "female"], "wife": ["woman", "female"],
    "boy": ["boy", "male", "age_child"], "girl": ["girl", "female", "age_child"],
    "baby": ["baby", "age_child"], "child": ["age_child"], "person": [], "people": [], "human": [], "face": [],
    "faces": [], "grandfather": ["man", "male", "age_senior"], "grandpa": ["man", "male", "age_senior"],
    "grandmother": ["woman", "female", "age_senior"], "grandma": ["woman", "female", "age_senior"],
}
ETH_WORDS = {"white": "white", "caucasian": "white", "european": "white", "black": "black", "african": "black",
             "asian": "asian", "chinese": "asian", "japanese": "asian", "korean": "asian", "vietnamese": "asian",
             "indian": "indian", "desi": "indian", "pakistani": "indian", "bangladeshi": "indian",
             "latino": "other", "latina": "other", "hispanic": "other", "arab": "other", "mixed": "other"}
AGE_WORDS = {"teen": "young", "teenage": "young", "teenager": "young", "young": "young", "youth": "young",
             "student": "young", "adult": "adult", "middle_aged": "middle_aged", "mature": "middle_aged",
             "old": "senior", "elderly": "senior", "senior": "senior", "aged": "senior"}
OBJECTS = set(CIFAR10) | set(CIFAR100) | set(GROUPS)


def _singular(w):
    for cand in (w, w[:-1] if w.endswith("s") else None, w[:-2] if w.endswith("es") else None,
                 w[:-3] + "y" if w.endswith("ies") else None):
        if cand and (cand in OBJECTS or cand in SYNONYMS):
            return SYNONYMS.get(cand, cand)
    return None


def parse_prompt(prompt: str) -> dict:
    text = " " + re.sub(r"[^a-z0-9\- ]+", " ", (prompt or "").lower()) + " "
    for ph, rep in PHRASES.items():
        text = text.replace(" " + ph + " ", " " + rep.replace(" ", "_") + " ")
    toks = [SYNONYMS.get(t, t) for t in text.split()]
    toks = [t.replace("old_man", "old man").replace("old_woman", "old woman") for t in toks]
    toks = " ".join(toks).split()
    is_person = any(t in PERSON_NOUNS for t in toks)
    words, understood, ignored = [], [], []

    def add(ws, shown):
        for w in ws:
            if w not in words:
                words.append(w)
        understood.append(shown)

    # numbers -> age ('30 year old', 'aged 70', '40s')
    m = re.search(r"\b(\d{1,3})\s*-?\s*(?:years?|yrs?|y/?o)\b", text) or re.search(r"\baged?\s+(\d{1,3})\b", text) \
        or re.search(r"\b(\d)0s\b", text)
    for t in toks:
        if t in PERSON_NOUNS:
            add(PERSON_NOUNS[t] + ["person"], t)
        elif is_person and t in ETH_WORDS:
            add([f"eth_{ETH_WORDS[t]}"], t)
        elif is_person and t in AGE_WORDS:
            add([f"age_{AGE_WORDS[t]}"], t.replace("_", "-"))
        elif t in COLORS and not (t == "orange" and not any(_singular(x) and x != "orange" for x in toks)):
            add([f"color_{t}"], t)
        elif _singular(t):
            w = _singular(t)
            add([w], t.replace("_", " "))
        elif t in STOP or t.isdigit() or re.fullmatch(r"\d0s|years?|yrs?|y/?o|aged?", t):
            continue
        else:
            ignored.append(t)
    if m and is_person:
        n = int(m.group(1)) * (10 if m.re.pattern.endswith(r"0s\b") else 1) + (5 if m.re.pattern.endswith(r"0s\b") else 0)
        if 0 <= n <= 116:
            words = [w for w in words if not w.startswith("age_")]
            words.append(f"age_{AGES[age_to_bucket(n)]}")
            understood.append(m.group(0).strip())
    # one age word only (the last one wins, e.g. 'old boy' -> senior)
    ages = [w for w in words if w.startswith("age_")]
    if len(ages) > 1:
        words = [w for w in words if not w.startswith("age_")] + [ages[-1]]
    words = with_groups(words)
    return {"prompt": prompt, "words": words, "ids": [INDEX[w] for w in words], "understood": understood,
            "ignored": list(dict.fromkeys(ignored)), "vocab_size": V}
