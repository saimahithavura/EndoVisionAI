
import json
import cv2
import numpy as np
from pathlib import Path

root = Path(r"C:\Users\MAHI\AndroidStudioProjects\EndoVisionAI\backend\ml\dataset\RCT-PEARL")

json_path = root / "Training" / "Annotations" / "1147.json"
image_matches = list((root / "Training" / "Images").rglob("1147.*"))

if not image_matches:
    raise FileNotFoundError("X-ray image 1147 was not found.")

image_path = image_matches[0]

with open(json_path, "r") as f:
    data = json.load(f)

image = cv2.imread(str(image_path))

if image is None:
    raise ValueError("Could not read the X-ray image.")

overlay = image.copy()
count = 0

for tooth in data.get("treated_teeth", []):
    for instrument in tooth.get("separated_instruments", []):
        polygon = np.array(instrument["polygon"], dtype=np.int32)

        if len(polygon) >= 3:
            cv2.fillPoly(overlay, [polygon], (0, 255, 0))
            cv2.polylines(image, [polygon], True, (0, 0, 255), 3)
            count += 1

image = cv2.addWeighted(overlay, 0.25, image, 0.75, 0)

output_path = root / "1147_instrument_preview.png"
cv2.imwrite(str(output_path), image)

print("Image:", image_path)
print("Instrument polygons drawn:", count)
print("Preview saved:", output_path)
