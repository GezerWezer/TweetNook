"""Other ways to write a searched word that search treats as the same word.

FTS5's default tokenizer splits words at apostrophes and hyphens, so "I'm" is indexed as "i"
and "m" and never matches "im". A search looks for both spellings instead of the index
storing them: joining words at the apostrophe there would turn "Alice's" into one word that
"alice" no longer finds.
"""

from __future__ import annotations

import re

# English contractions people also write without the apostrophe. Those that then read as
# another word are left out, or "well" would find every "we'll": he'll, I'd, I'll, she'd,
# she'll, we'd, we'll and we're. "It's" stays, since "its" is so often written for it.
# The demo's copy is in demo/search.js.
CONTRACTIONS = (
    "ain't aren't can't could've couldn't didn't doesn't don't hadn't hasn't haven't he'd he's "
    "here's how's i'm i've isn't it'll it's let's mustn't shan't she's should've shouldn't "
    "that'll that's there's they'd they'll they're they've wasn't we've weren't what's when's "
    "where's who's why's won't would've wouldn't y'all you'd you'll you're you've"
).split()
_CONTRACTED = {word.replace("'", ""): word for word in CONTRACTIONS}
_HYPHENATED = re.compile(r"\w+(?:[-\u2010\u2011]\w+)+")


def other_spellings(term: str) -> tuple[str, ...]:
    """The other spellings to look for along with an unquoted search word.

    A contraction is matched with and without its apostrophe. A hyphenated word is also matched
    as one word, but not the reverse: nothing says where "wifi" would be split. Quoted words
    and prefixes are looked for as written. Punctuation around a word is ignored, as the index
    ignores it.
    """
    if term.startswith('"') or term.endswith("*"):
        return ()
    word = re.sub(r"^\W+|\W+$", "", term.replace("\u2019", "'").casefold())
    if word in _CONTRACTED:
        return (_CONTRACTED[word],)
    joined = word.replace("'", "")
    if _CONTRACTED.get(joined) == word:
        return (joined,)
    if _HYPHENATED.fullmatch(word):
        return (re.sub(r"[-\u2010\u2011]", "", word),)
    return ()
