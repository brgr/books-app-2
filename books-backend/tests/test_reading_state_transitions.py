import pytest
from fastapi import status

from tests.reading_dates import TODAY


@pytest.mark.parametrize("page_count", [300, 0, None])
def test_start_initializes_progress_at_zero(
    client, auth_headers, sample_book_data, page_count
):
    book_id = client.post(
        "/api/books",
        json={**sample_book_data, "page_count": page_count},
        headers=auth_headers,
    ).json()["id"]

    response = client.put(
        f"/api/books/{book_id}/reading-state",
        json={"state": "started", "reading_date": TODAY},
        headers=auth_headers,
    )

    assert response.status_code == status.HTTP_200_OK
    expected_progress = {
        "unit": "page" if page_count is not None else "percent",
        "value": 0,
    }
    assert response.json()["progress"] == expected_progress
    saved = client.get(f"/api/books/{book_id}", headers=auth_headers).json()
    assert saved["progress"] == expected_progress
    events = client.get(f"/api/books/{book_id}/events", headers=auth_headers).json()
    assert sorted(event["event_type"] for event in events) == [
        "added_to_library",
        "started_reading",
    ]


@pytest.mark.parametrize("previous_shelf", ["paused", "finished", "abandoned"])
def test_resume_preserves_progress_and_new_cycle_resets_it(
    client, auth_headers, sample_book_data, previous_shelf
):
    book_id = client.post(
        "/api/books", json=sample_book_data, headers=auth_headers
    ).json()["id"]
    client.put(
        f"/api/books/{book_id}/reading-state",
        json={"state": "started", "reading_date": TODAY},
        headers=auth_headers,
    )
    response = client.post(
        f"/api/books/{book_id}/progress",
        json={"unit": "percent", "value": 42.5},
        headers=auth_headers,
    )
    assert response.status_code == status.HTTP_200_OK
    response = client.put(
        f"/api/books/{book_id}/reading-state",
        json={"state": previous_shelf, "reading_date": TODAY},
        headers=auth_headers,
    )
    assert response.status_code == status.HTTP_200_OK

    response = client.put(
        f"/api/books/{book_id}/reading-state",
        json={"state": "started", "reading_date": TODAY},
        headers=auth_headers,
    )

    assert response.status_code == status.HTTP_200_OK
    assert response.json()["progress"] == (
        {"unit": "percent", "value": 42.5}
        if previous_shelf == "paused"
        else {"unit": "page", "value": 0}
    )


def test_only_a_currently_reading_book_can_be_paused(
    client, auth_headers, sample_book_data
):
    book_id = client.post(
        "/api/books", json=sample_book_data, headers=auth_headers
    ).json()["id"]

    response = client.put(
        f"/api/books/{book_id}/reading-state",
        json={"state": "paused", "reading_date": TODAY},
        headers=auth_headers,
    )

    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert response.json()["detail"] == "Cannot move from 'want_to_read' to 'paused'"


def test_pause_resume_and_abandon_move_the_single_reading_placement(
    client, auth_headers, sample_book_data
):
    book_id = client.post(
        "/api/books", json=sample_book_data, headers=auth_headers
    ).json()["id"]

    for shelf in ("started", "paused", "started", "abandoned", "started"):
        response = client.put(
            f"/api/books/{book_id}/reading-state",
            json={"state": shelf, "reading_date": TODAY},
            headers=auth_headers,
        )
        assert response.status_code == status.HTTP_200_OK
        assert response.json()["reading_state"] == shelf

    events = client.get(f"/api/books/{book_id}/events", headers=auth_headers).json()
    assert {event["event_type"] for event in events} >= {
        "started_reading",
        "paused_reading",
        "resumed_reading",
        "abandoned_reading",
    }


def test_pause_resume_and_abandon_record_the_stated_date(
    client, auth_headers, sample_book_data
):
    book_id = client.post(
        "/api/books", json=sample_book_data, headers=auth_headers
    ).json()["id"]
    april = {"value": "2026-04-01T00:00:00", "precision": "month"}

    for shelf in ("started", "paused", "started", "abandoned"):
        response = client.put(
            f"/api/books/{book_id}/reading-state",
            json={"state": shelf, "reading_date": april},
            headers=auth_headers,
        )
        assert response.status_code == status.HTTP_200_OK

    events = client.get(f"/api/books/{book_id}/events", headers=auth_headers).json()
    reading_dates = {
        event["event_type"]: event["reading_date"]
        for event in events
        if event["event_type"]
        in {"paused_reading", "resumed_reading", "abandoned_reading"}
    }
    assert reading_dates == {
        "paused_reading": april,
        "resumed_reading": april,
        "abandoned_reading": april,
    }
