import json
from pathlib import Path

data_folder = Path(__file__).resolve().parent / "Data"

csv_text = (data_folder / "items.csv").read_text(encoding="utf-8")

js_text = (
    "// Generated backup copy of items.csv\n"
    "window.ITEMS_CSV = " + json.dumps(csv_text) + ";\n"
)

(data_folder / "items.js").write_text(js_text, encoding="utf-8")

print("items.js successfully generated!")