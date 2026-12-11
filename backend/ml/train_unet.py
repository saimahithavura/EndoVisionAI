
import random
from pathlib import Path

import cv2
import numpy as np
import torch
import torch.nn as nn
from torch.utils.data import Dataset, DataLoader, WeightedRandomSampler


ROOT = Path(__file__).parent
DATA = ROOT / "dataset" / "segmentation"
MODEL_DIR = ROOT / "models"

SIZE = 384
BATCH_SIZE = 2
EPOCHS = 20
DEVICE = torch.device("cuda" if torch.cuda.is_available() else "cpu")

random.seed(42)
np.random.seed(42)
torch.manual_seed(42)


class InstrumentDataset(Dataset):
    def __init__(self, split, augment=False):
        self.image_dir = DATA / split / "images"
        self.mask_dir = DATA / split / "masks"
        self.augment = augment

        self.files = sorted(self.image_dir.glob("*.png"))
        self.positive = []
        self.negative = []

        for path in self.files:
            mask_path = self.mask_dir / path.name
            mask = cv2.imread(str(mask_path), 0)

            if mask is None:
                continue

            if np.any(mask):
                self.positive.append(path)
            else:
                self.negative.append(path)

        self.files = self.positive + self.negative

    def __len__(self):
        return len(self.files)

    def __getitem__(self, index):
        path = self.files[index]
        mask_path = self.mask_dir / path.name

        image = cv2.imread(str(path), cv2.IMREAD_GRAYSCALE)
        mask = cv2.imread(str(mask_path), cv2.IMREAD_GRAYSCALE)

        image = cv2.resize(image, (SIZE, SIZE))
        mask = cv2.resize(
            mask, (SIZE, SIZE),
            interpolation=cv2.INTER_NEAREST
        )

        if self.augment and random.random() < 0.5:
            image = cv2.flip(image, 1)
            mask = cv2.flip(mask, 1)

        image = image.astype(np.float32) / 255.0
        mask = (mask > 127).astype(np.float32)

        image = torch.from_numpy(image).unsqueeze(0)
        mask = torch.from_numpy(mask).unsqueeze(0)

        return image, mask


class DoubleConv(nn.Module):
    def __init__(self, in_channels, out_channels):
        super().__init__()
        self.layers = nn.Sequential(
            nn.Conv2d(in_channels, out_channels, 3, padding=1),
            nn.BatchNorm2d(out_channels),
            nn.ReLU(inplace=True),
            nn.Conv2d(out_channels, out_channels, 3, padding=1),
            nn.BatchNorm2d(out_channels),
            nn.ReLU(inplace=True)
        )

    def forward(self, x):
        return self.layers(x)


class UNet(nn.Module):
    def __init__(self):
        super().__init__()

        self.enc1 = DoubleConv(1, 16)
        self.enc2 = DoubleConv(16, 32)
        self.enc3 = DoubleConv(32, 64)

        self.pool = nn.MaxPool2d(2)
        self.bottleneck = DoubleConv(64, 128)

        self.up3 = nn.ConvTranspose2d(128, 64, 2, stride=2)
        self.dec3 = DoubleConv(128, 64)

        self.up2 = nn.ConvTranspose2d(64, 32, 2, stride=2)
        self.dec2 = DoubleConv(64, 32)

        self.up1 = nn.ConvTranspose2d(32, 16, 2, stride=2)
        self.dec1 = DoubleConv(32, 16)

        self.output = nn.Conv2d(16, 1, 1)

    def forward(self, x):
        e1 = self.enc1(x)
        e2 = self.enc2(self.pool(e1))
        e3 = self.enc3(self.pool(e2))

        b = self.bottleneck(self.pool(e3))

        d3 = self.up3(b)
        d3 = self.dec3(torch.cat([d3, e3], dim=1))

        d2 = self.up2(d3)
        d2 = self.dec2(torch.cat([d2, e2], dim=1))

        d1 = self.up1(d2)
        d1 = self.dec1(torch.cat([d1, e1], dim=1))

        return self.output(d1)


def dice_score(prediction, target):
    prediction = (prediction > 0.5).float()

    intersection = (prediction * target).sum()
    denominator = prediction.sum() + target.sum()

    return ((2 * intersection + 1e-7) /
            (denominator + 1e-7)).item()


def calculate_loss(logits, target):
    probabilities = torch.sigmoid(logits)

    # Weighted BCE gives more importance to small instrument regions
    bce = nn.functional.binary_cross_entropy_with_logits(
        logits,
        target,
        pos_weight=torch.tensor(
            [20.0], device=logits.device
        )
    )

    # Dice loss
    intersection = (probabilities * target).sum()
    denominator = probabilities.sum() + target.sum()

    dice_loss = 1 - (
        (2 * intersection + 1e-7) /
        (denominator + 1e-7)
    )

    return bce + dice_loss


def evaluate(model, loader):
    model.eval()
    scores = []
    losses = []

    with torch.no_grad():
        for images, masks in loader:
            images = images.to(DEVICE)
            masks = masks.to(DEVICE)

            logits = model(images)
            losses.append(calculate_loss(logits, masks).item())

            for prediction, target in zip(
                torch.sigmoid(logits), masks
            ):
                if target.sum().item() > 0:
                    scores.append(dice_score(prediction, target))

    return (
        float(np.mean(losses)),
        float(np.mean(scores)) if scores else 0.0
    )


def main():
    MODEL_DIR.mkdir(parents=True, exist_ok=True)

    train_data = InstrumentDataset("Training", augment=True)
    val_data = InstrumentDataset("Validation")
    test_data = InstrumentDataset("Testing")

    print("Device:", DEVICE)
    print("Training positive:", len(train_data.positive))
    print("Training negative:", len(train_data.negative))
    print("Validation:", len(val_data))
    print("Testing:", len(test_data))

    if not train_data.positive:
        raise RuntimeError("No positive training masks found.")

    if not val_data.positive:
        raise RuntimeError("No positive validation masks found.")

    weights = [
        1.0 / len(train_data.positive)
        if i < len(train_data.positive)
        else 1.0 / len(train_data.negative)
        for i in range(len(train_data))
    ]

    sampler = WeightedRandomSampler(
        weights, num_samples=52, replacement=True
    )

    train_loader = DataLoader(
        train_data, batch_size=BATCH_SIZE, sampler=sampler
    )

    val_loader = DataLoader(
        val_data, batch_size=BATCH_SIZE, shuffle=False
    )

    test_loader = DataLoader(
        test_data, batch_size=BATCH_SIZE, shuffle=False
    )

    model = UNet().to(DEVICE)
    optimizer = torch.optim.Adam(model.parameters(), lr=0.001)

    best_dice = -1.0
    best_path = MODEL_DIR / "instrument_unet.pth"

    for epoch in range(EPOCHS):
        model.train()
        train_losses = []

        for images, masks in train_loader:
            images = images.to(DEVICE)
            masks = masks.to(DEVICE)

            optimizer.zero_grad()

            logits = model(images)
            loss = calculate_loss(logits, masks)

            loss.backward()
            optimizer.step()

            train_losses.append(loss.item())

        val_loss, val_dice = evaluate(model, val_loader)

        print(
            f"Epoch {epoch + 1}/{EPOCHS} | "
            f"Train Loss: {np.mean(train_losses):.4f} | "
            f"Val Loss: {val_loss:.4f} | "
            f"Positive Val Dice: {val_dice:.4f}"
        )

        if val_dice > best_dice:
            best_dice = val_dice
            torch.save(model.state_dict(), best_path)

    print("\nLoading best validation checkpoint...")
    model.load_state_dict(
        torch.load(best_path, map_location=DEVICE, weights_only=True)
    )

    test_loss, test_dice = evaluate(model, test_loader)

    print("\nFinal held-out test results")
    print("Test loss:", round(test_loss, 4))
    print("Positive-image Dice:", round(test_dice, 4))
    print("Model saved:", best_path)
    print("Experimental training completed.")


if __name__ == "__main__":
    main()
