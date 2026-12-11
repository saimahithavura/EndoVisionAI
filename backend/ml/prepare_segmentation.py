
import json
import cv2
import numpy as np
from pathlib import Path

ROOT = Path(__file__).parent
DATASET = ROOT / "dataset" / "RCT-PEARL"
OUTPUT = ROOT / "dataset" / "segmentation"

splits = ["Training", "Validation", "Testing"]

for split in splits:
    image_dir = DATASET / split / "Images"
    annotation_dir = DATASET / split / "Annotations"

    output_images = OUTPUT / split / "images"
    output_masks = OUTPUT / split / "masks"

    output_images.mkdir(parents=True, exist_ok=True)
    output_masks.mkdir(parents=True, exist_ok=True)

    positive_count = 0
    total_count = 0

    for json_path in sorted(annotation_dir.glob("*.json")):
        with open(json_path, "r") as f:
            data = json.load(f)

        image_id = json_path.stem
        matches = list(image_dir.rglob(image_id + ".*"))

        if not matches:
            print("Missing image:", image_id)
            continue

        image = cv2.imread(str(matches[0]))

        if image is None:
            print("Unreadable image:", image_id)
            continue

        height, width = image.shape[:2]
        mask = np.zeros((height, width), dtype=np.uint8)

        for tooth in data.get("treated_teeth", []):
            for instrument in tooth.get("separated_instruments", []):
                polygon = np.asarray(
                    instrument.get("polygon", []),
                    dtype=np.int32
                )

                if polygon.ndim == 2 and polygon.shape[0] >= 3:
                    cv2.fillPoly(mask, [polygon], 255)

        if np.any(mask):
            positive_count += 1

        cv2.imwrite(
            str(output_images / f"{image_id}.png"), image
        )
        cv2.imwrite(
            str(output_masks / f"{image_id}.png"), mask
        )

        total_count += 1

    print(
        f"{split}: {total_count} images, "
        f"{positive_count} positive masks, "
        f"{total_count - positive_count} empty masks"
    )

print("Segmentation dataset preparation completed.")
