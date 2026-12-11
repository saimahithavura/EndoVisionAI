
from pathlib import Path
import cv2
import numpy as np
import torch

from train_unet import UNet, DEVICE, DATA, SIZE

ROOT = Path(__file__).parent
MODEL_PATH = ROOT / "models" / "instrument_unet.pth"
OUTPUT = ROOT / "preview_instrument_predictions"

OUTPUT.mkdir(exist_ok=True)

model = UNet().to(DEVICE)
model.load_state_dict(torch.load(MODEL_PATH, map_location=DEVICE, weights_only=True))
model.eval()

image_dir = DATA / "Validation" / "images"
mask_dir = DATA / "Validation" / "masks"

with torch.no_grad():
    for path in sorted(image_dir.glob("*.png")):
        image = cv2.imread(str(path), 0)
        mask = cv2.imread(str(mask_dir / path.name), 0)

        if image is None or mask is None or not np.any(mask):
            continue

        h, w = image.shape

        resized = cv2.resize(image, (SIZE, SIZE))
        tensor = torch.from_numpy(
            resized.astype(np.float32) / 255.0
        ).unsqueeze(0).unsqueeze(0).to(DEVICE)

        prediction = torch.sigmoid(model(tensor))[0, 0].cpu().numpy()

        predicted_mask = (prediction > 0.5).astype(np.uint8)
        predicted_mask = cv2.resize(
            predicted_mask, (w, h),
            interpolation=cv2.INTER_NEAREST
        )

        actual_mask = (mask > 127).astype(np.uint8)

        original = cv2.cvtColor(image, cv2.COLOR_GRAY2BGR)

        actual_overlay = original.copy()
        actual_overlay[actual_mask > 0] = (0, 255, 0)
        actual_overlay = cv2.addWeighted(
            original, 0.65, actual_overlay, 0.35, 0
        )

        predicted_overlay = original.copy()
        predicted_overlay[predicted_mask > 0] = (0, 0, 255)
        predicted_overlay = cv2.addWeighted(
            original, 0.65, predicted_overlay, 0.35, 0
        )

        panels = [original, actual_overlay, predicted_overlay]

        for panel, label in zip(
            panels, ["Original", "Actual mask (green)", "Prediction (red)"]
        ):
            cv2.putText(
                panel, label, (10, 25),
                cv2.FONT_HERSHEY_SIMPLEX, 0.65,
                (255, 255, 0), 2
            )

        comparison = np.hstack(panels)
        cv2.imwrite(str(OUTPUT / f"preview_{path.stem}.png"), comparison)

print("Preview images saved to:", OUTPUT.resolve())
