from flask import Flask, request, jsonify, send_from_directory
from pathlib import Path
from datetime import datetime
import json
import uuid
import threading
import webbrowser


BASE_DIR = Path(__file__).resolve().parent
DATA_FILE = BASE_DIR / "data.json"

app = Flask(__name__)


def new_data():
    return {"rooms": {}}


def load_data():
    if not DATA_FILE.exists():
        save_data(new_data())
        return new_data()

    try:
        with open(DATA_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
    except json.JSONDecodeError:
        data = new_data()
        save_data(data)

    if "rooms" not in data:
        data["rooms"] = {}
        save_data(data)

    return data


def save_data(data):
    with open(DATA_FILE, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=4)


def make_id():
    return uuid.uuid4().hex[:8]


def make_room(title):
    if title == "":
        raise ValueError("약속 이름을 입력해 주세요.")

    data = load_data()
    room_id = make_id()

    while room_id in data["rooms"]:
        room_id = make_id()

    room = {
        "id": room_id,
        "title": title,
        "created_at": datetime.now().strftime("%Y-%m-%d %H:%M"),
        "people": {}
    }

    data["rooms"][room_id] = room
    save_data(data)

    return room


def find_room(room_id):
    data = load_data()
    room = data["rooms"].get(room_id)

    if room is None:
        raise ValueError("방을 찾을 수 없습니다.")

    if "people" not in room:
        room["people"] = {}

    return room


def update_room(room):
    data = load_data()
    data["rooms"][room["id"]] = room
    save_data(data)


def room_list():
    data = load_data()
    result = []

    for room in data["rooms"].values():
        people = room.get("people", {})

        result.append({
            "id": room["id"],
            "title": room["title"],
            "created_at": room["created_at"],
            "people_count": len(people)
        })

    result.reverse()
    return result


def parse_times(text):
    text = text.replace(",", " ")
    words = text.split()

    if len(words) == 0:
        raise ValueError("가능한 일정을 입력해 주세요.")

    if len(words) % 2 != 0:
        raise ValueError("날짜와 시간을 한 쌍으로 입력해 주세요.")

    result = []

    for i in range(0, len(words), 2):
        day = words[i]
        time = words[i + 1]

        if not time.endswith("시"):
            raise ValueError("시간은 13시, 14시처럼 입력해 주세요.")

        hour_text = time.replace("시", "")

        if not hour_text.isdigit():
            raise ValueError("시간은 숫자+시 형식으로 입력해 주세요.")

        hour = int(hour_text)

        if hour < 0 or hour > 24:
            raise ValueError("시간은 0시부터 24시 사이로 입력해 주세요.")

        result.append(f"{day} {hour}시")

    return result


def add_person(room_id, name, time_text):
    if name == "":
        raise ValueError("이름을 입력해 주세요.")

    room = find_room(room_id)
    times = parse_times(time_text)

    room["people"][name] = {
        "name": name,
        "times": times,
        "updated_at": datetime.now().strftime("%Y-%m-%d %H:%M")
    }

    update_room(room)
    return room


def delete_person(room_id, name):
    room = find_room(room_id)

    if name in room["people"]:
        del room["people"][name]

    update_room(room)
    return room


def time_count(room):
    total = 0

    for person in room.get("people", {}).values():
        total += len(person.get("times", []))

    return total


def room_data(room):
    people = room.get("people", {})

    return {
        "id": room["id"],
        "title": room["title"],
        "created_at": room["created_at"],
        "people": people,
        "people_count": len(people),
        "time_count": time_count(room)
    }


def check_result(room_id):
    room = find_room(room_id)
    people = room.get("people", {})

    if len(people) == 0:
        return {
            "ok": False,
            "msg": "아직 등록된 사람이 없습니다.",
            "kind": "empty",
            "same_times": [],
            "same_days": [],
            "items": []
        }

    names = list(people.keys())
    time_sets = []

    for name in names:
        time_sets.append(set(people[name].get("times", [])))

    same_times = time_sets[0]

    for times in time_sets[1:]:
        same_times = same_times.intersection(times)

    same_times = sorted(list(same_times))

    if len(same_times) > 0:
        return {
            "ok": True,
            "msg": "모두 가능한 시간이 있습니다.",
            "kind": "same",
            "same_times": same_times,
            "same_days": [],
            "items": [
                {
                    "day": item.split()[0],
                    "text": item,
                    "hours": [],
                    "avg": None
                }
                for item in same_times
            ]
        }

    day_sets = []

    for name in names:
        days = set()

        for item in people[name].get("times", []):
            days.add(item.split()[0])

        day_sets.append(days)

    same_days = day_sets[0]

    for days in day_sets[1:]:
        same_days = same_days.intersection(days)

    same_days = sorted(list(same_days))

    if len(same_days) == 0:
        return {
            "ok": False,
            "msg": "겹치는 날짜가 없습니다.",
            "kind": "none",
            "same_times": [],
            "same_days": [],
            "items": []
        }

    items = []

    for day in same_days:
        hours = []

        for name in names:
            for item in people[name].get("times", []):
                if item.startswith(day):
                    hour = int(item.split()[1].replace("시", ""))
                    hours.append(hour)

        avg = sum(hours) / len(hours)
        pick = round(avg)

        items.append({
            "day": day,
            "hours": hours,
            "avg": round(avg, 1),
            "pick": pick,
            "text": f"{day} {pick}시"
        })

    return {
        "ok": True,
        "msg": "같은 시간은 없지만, 겹치는 날짜 기준으로 시간을 추천했습니다.",
        "kind": "avg",
        "same_times": [],
        "same_days": same_days,
        "items": items
    }


@app.route("/")
def index():
    return send_from_directory(BASE_DIR, "index.html")


@app.route("/style.css")
def style():
    return send_from_directory(BASE_DIR, "style.css")


@app.route("/script.js")
def script():
    return send_from_directory(BASE_DIR, "script.js")


@app.route("/api/rooms", methods=["GET"])
def get_rooms():
    return jsonify({
        "success": True,
        "rooms": room_list()
    })


@app.route("/api/rooms", methods=["POST"])
def create_room():
    body = request.get_json(silent=True) or {}
    title = body.get("title", "").strip()

    try:
        room = make_room(title)
    except ValueError as e:
        return jsonify({
            "success": False,
            "message": str(e)
        }), 400

    return jsonify({
        "success": True,
        "room": room_data(room)
    })


@app.route("/api/rooms/<room_id>", methods=["GET"])
def get_room(room_id):
    try:
        room = find_room(room_id)
    except ValueError as e:
        return jsonify({
            "success": False,
            "message": str(e)
        }), 404

    return jsonify({
        "success": True,
        "room": room_data(room)
    })


@app.route("/api/rooms/<room_id>/people", methods=["POST"])
def save_person(room_id):
    body = request.get_json(silent=True) or {}

    name = body.get("name", "").strip()
    time_text = body.get("time_text", "").strip()

    try:
        room = add_person(room_id, name, time_text)
    except ValueError as e:
        return jsonify({
            "success": False,
            "message": str(e)
        }), 400

    return jsonify({
        "success": True,
        "room": room_data(room)
    })


@app.route("/api/rooms/<room_id>/people/<name>", methods=["DELETE"])
def remove_person(room_id, name):
    try:
        room = delete_person(room_id, name)
    except ValueError as e:
        return jsonify({
            "success": False,
            "message": str(e)
        }), 404

    return jsonify({
        "success": True,
        "room": room_data(room)
    })


@app.route("/api/rooms/<room_id>/result", methods=["GET"])
def result(room_id):
    try:
        data = check_result(room_id)
    except ValueError as e:
        return jsonify({
            "success": False,
            "message": str(e)
        }), 404

    return jsonify({
        "success": True,
        "result": data
    })


@app.route("/api/reset", methods=["POST"])
def reset():
    save_data(new_data())

    return jsonify({
        "success": True
    })


def open_page():
    webbrowser.open("http://127.0.0.1:8000")


if __name__ == "__main__":
    print("MeetPick 실행")
    print("http://127.0.0.1:8000")
    threading.Timer(1.0, open_page).start()
    app.run(host="127.0.0.1", port=8000, debug=False)
