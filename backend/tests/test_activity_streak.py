from datetime import date

from app.routers.nutrition import activity_streak

TODAY = date(2026, 12, 10)


def test_streak_counts_consecutive_days_ending_today():
    assert activity_streak(["2026-12-10", "2026-12-09", "2026-12-08", "2026-12-06"], TODAY) == 3


def test_empty_today_keeps_yesterdays_run():
    assert activity_streak(["2026-12-09", "2026-12-08"], TODAY) == 2


def test_gap_before_yesterday_resets_to_zero():
    assert activity_streak(["2026-12-07"], TODAY) == 0
