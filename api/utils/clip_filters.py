"""Filters shared by player and game clip queries."""

from dataclass.clips import Clip


def clip_filters(args):
    criteria = []
    quarter = args.get("quarter")
    if quarter == "ot":
        criteria.append(Clip.period > 4)
    elif quarter in ("1", "2", "3", "4"):
        criteria.append(Clip.period == int(quarter))
    elif quarter:
        raise ValueError("Invalid quarter.")
    if args.get("clutch") == "1":
        criteria.append(Clip.is_clutch.is_(True))
    return criteria
