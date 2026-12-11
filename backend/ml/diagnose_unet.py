
from pathlib import Path
import cv2
import numpy as np
import torch

from train_unet import UNet, DEVICE, DATA, SIZE

model_path = Path(__file__).parent / "models" / "instrument_unet.pth"

model = UNet().to(DEVICE)
model.load_state_dict(torch.load(model_path, map_location=DEVICE, weights_only=True))
model.eval()

image_dir = DATA / "Validation" / "images"
mask_dir = DATA / "Validation" / "masks"

positive_count = 0

with torch.no_grad():
    for image_path in sorted(image_dir.glob("*.png")):
        mask_path = mask_dir / image_path.name

        image = cv2.imread(str(image_path), 0)
        mask = cv2.imread(str(mask_path), 0)

        if image is None or mask is None:
            continue

        if not np.any(mask):
            continue

        positive_count += 1

        image = cv2.resize(image, (SIZE, SIZE))
        mask = cv2.resize(
            mask, (SIZE, SIZE),
            interpolation=cv2.INTER_NEAREST
        )

        x = torch.from_numpy(
            image.astype(np.float32) / 255.0
        ).unsqueeze(0).unsqueeze(0).to(DEVICE)

        prediction = torch.sigmoid(model(x))[0, 0].cpu().numpy()
        target = mask > 127

        print("\nImage:", image_path.name)
        print("Actual instrument pixels:", int(target.sum()))
        print("Maximum predicted probability:", round(float(prediction.max()), 5))
        print("Mean predicted probability:", round(float(prediction.mean()), 5))

        for threshold in [0.1, 0.2, 0.3, 0.5]:
            predicted = prediction > threshold
            intersection = np.logical_and(predicted, target).sum()
            denominator = predicted.sum() + target.sum()

            dice = (2 * intersection / denominator) if denominator else 0

            print(
                f"Threshold {threshold}: "
                f"Predicted pixels={predicted.sum()}, Dice={dice:.5f}"
            )

print("\nPositive validation images checked:", positive_count)
