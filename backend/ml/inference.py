
import sys
import os
import json
from pathlib import Path

import cv2
import numpy as np
import torch
import torch.nn as nn


ROOT = Path(__file__).parent
MODEL_PATH = ROOT / "models" / "instrument_unet.pth"
SIZE = 384
DEVICE = torch.device("cpu")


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


def analyze_tooth_axis_pca(gray_image):
    """
    Estimate principal axis orientation of an isolated radiopaque tooth/root structure
    using border-cropped CLAHE preprocessing, high-intensity contour extraction,
    and OpenCV PCA with strict geometric quality checks.
    """
    if gray_image is None or gray_image.size == 0:
        return {
            "status": "Axis Extraction Unsuccessful",
            "measuredAngleDeg": None,
            "referenceAxis": "Image vertical axis (uncalibrated)",
            "isCalibrated": False,
            "reason": "Unreadable or empty radiographic image."
        }

    resized = cv2.resize(gray_image, (SIZE, SIZE))
    margin = int(SIZE * 0.08)
    roi = resized[margin:-margin, margin:-margin]
    roi_h, roi_w = roi.shape
    roi_area = float(roi_h * roi_w)

    if float(np.std(roi)) < 5.0:
        return {
            "status": "Axis Extraction Unsuccessful",
            "measuredAngleDeg": None,
            "referenceAxis": "Image vertical axis (uncalibrated)",
            "isCalibrated": False,
            "reason": "Insufficient radiographic contrast to isolate a tooth structure."
        }

    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8)).apply(roi)
    blur = cv2.GaussianBlur(clahe, (5, 5), 0)
    hi_thresh = float(np.percentile(blur, 88))
    _, bin_mask = cv2.threshold(blur, hi_thresh, 255, cv2.THRESH_BINARY)
    bin_mask = cv2.morphologyEx(bin_mask, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    bin_mask = cv2.morphologyEx(bin_mask, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))

    contours, _ = cv2.findContours(bin_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return {
            "status": "Axis Extraction Unsuccessful",
            "measuredAngleDeg": None,
            "referenceAxis": "Image vertical axis (uncalibrated)",
            "isCalibrated": False,
            "reason": "No dense dental structure contours detected inside radiograph ROI."
        }

    best = None
    rejection_reasons = set()

    for contour in contours:
        area = float(cv2.contourArea(contour))
        if area < 150.0:
            rejection_reasons.add("contours too small")
            continue
        if area > 0.35 * roi_area:
            rejection_reasons.add("contour spans broad multi-tooth/background region")
            continue

        _, _, bw, bh = cv2.boundingRect(contour)
        if bw > 0.85 * roi_w and bh > 0.85 * roi_h:
            rejection_reasons.add("contour spans outer ROI bounds")
            continue

        rect = cv2.minAreaRect(contour)
        rw, rh = rect[1]
        if rw <= 0 or rh <= 0:
            continue
        elongation = max(rw, rh) / min(rw, rh)
        if elongation < 2.2:
            rejection_reasons.add("insufficient axis elongation")
            continue

        hull = cv2.convexHull(contour)
        hull_area = float(cv2.contourArea(hull))
        solidity = area / hull_area if hull_area > 0 else 0.0
        if solidity < 0.55:
            rejection_reasons.add("low contour solidity from merged structures")
            continue

        pts = contour.reshape(-1, 2).astype(np.float64)
        if len(pts) < 5:
            continue

        _, eigvecs, eigvals = cv2.PCACompute2(pts, mean=np.empty((0)))
        ev0 = float(eigvals[0][0]) if eigvals.size >= 1 else 0.0
        ev1 = float(eigvals[1][0]) if eigvals.size >= 2 else 0.0
        if ev1 <= 1e-6 or (ev0 / ev1) < 3.5:
            rejection_reasons.add("weak principal axis dominance")
            continue

        vx, vy = float(eigvecs[0][0]), float(eigvecs[0][1])
        angle_deg = round(float(np.degrees(np.arctan2(abs(vx), abs(vy)))), 2)
        score = area * min(elongation, 8.0)

        if best is None or score > best["score"]:
            best = {
                "score": score,
                "angleDeg": angle_deg,
                "area": int(area),
                "elongation": round(elongation, 2),
                "solidity": round(solidity, 3),
                "pcaRatio": round(ev0 / ev1, 2)
            }

    if best is None:
        detail = ", ".join(sorted(rejection_reasons)) if rejection_reasons else "contour quality checks failed"
        return {
            "status": "Axis Extraction Unsuccessful",
            "measuredAngleDeg": None,
            "referenceAxis": "Image vertical axis (uncalibrated)",
            "isCalibrated": False,
            "reason": f"No isolated single-tooth or root-canal axis passed quality checks ({detail})."
        }

    return {
        "status": "Experimental Axis Measured",
        "measuredAngleDeg": best["angleDeg"],
        "referenceAxis": "Image vertical axis (uncalibrated)",
        "isCalibrated": False,
        "contourAreaPixels": best["area"],
        "elongationRatio": best["elongation"],
        "solidity": best["solidity"],
        "pcaVarianceRatio": best["pcaRatio"],
        "reason": None
    }


def analyze_image_quality(gray_image):
    """
    Measure objective radiographic image quality metrics using OpenCV:
    Laplacian sharpness variance, brightness mean, contrast std, original resolution,
    and shadow/highlight exposure characteristics.
    Rating thresholds (Good / Moderate / Poor) are calibrated against the dental
    periapical dataset and real clinical uploads.
    """
    if gray_image is None or gray_image.size == 0:
        return None

    height, width = gray_image.shape
    min_dim = min(width, height)
    laplacian_var = round(float(cv2.Laplacian(gray_image, cv2.CV_64F).var()), 2)
    brightness_mean = round(float(np.mean(gray_image)), 2)
    contrast_std = round(float(np.std(gray_image)), 2)
    underexposed_pct = round(float(np.mean(gray_image < 15) * 100.0), 2)
    overexposed_pct = round(float(np.mean(gray_image > 240) * 100.0), 2)
    p5 = float(np.percentile(gray_image, 5))
    p95 = float(np.percentile(gray_image, 95))
    dynamic_range = round(max(0.0, p95 - p5), 2)

    if underexposed_pct > 25.0 and overexposed_pct > 15.0:
        exposure_status = "High Clipping"
    elif underexposed_pct > 20.0 or brightness_mean < 65.0:
        exposure_status = "Underexposed / Dark"
    elif overexposed_pct > 20.0 or brightness_mean > 200.0:
        exposure_status = "Overexposed / Bright"
    elif underexposed_pct > 12.0:
        exposure_status = "Mild Underexposure"
    elif overexposed_pct > 12.0:
        exposure_status = "Mild Overexposure"
    else:
        exposure_status = "Balanced Exposure"

    if (
        min_dim < 256
        or laplacian_var < 25.0
        or contrast_std < 20.0
        or brightness_mean < 45.0
        or brightness_mean > 220.0
        or underexposed_pct > 35.0
        or overexposed_pct > 35.0
    ):
        rating = "Poor"
    elif (
        min_dim >= 384
        and laplacian_var >= 80.0
        and contrast_std >= 35.0
        and 75.0 <= brightness_mean <= 190.0
        and underexposed_pct <= 15.0
        and overexposed_pct <= 15.0
    ):
        rating = "Good"
    else:
        rating = "Moderate"

    resolution = f"{width} × {height}"
    summary = f"{rating} — Sharpness {laplacian_var:.1f}, Contrast {contrast_std:.1f} ({exposure_status})"

    return {
        "rating": rating,
        "summary": summary,
        "resolution": resolution,
        "width": int(width),
        "height": int(height),
        "laplacianVariance": laplacian_var,
        "brightnessMean": brightness_mean,
        "contrastStd": contrast_std,
        "underexposedPercent": underexposed_pct,
        "overexposedPercent": overexposed_pct,
        "dynamicRange": dynamic_range,
        "exposureStatus": exposure_status,
    }


def run_inference(image_path):
    if not os.path.isfile(image_path):
        raise FileNotFoundError("Uploaded X-ray image not found.")

    if not MODEL_PATH.is_file():
        raise FileNotFoundError("Trained U-Net model checkpoint not found.")

    image = cv2.imread(image_path, cv2.IMREAD_GRAYSCALE)

    if image is None:
        raise ValueError("Unable to read the uploaded image.")

    original_height, original_width = image.shape

    resized = cv2.resize(image, (SIZE, SIZE))
    normalized = resized.astype(np.float32) / 255.0

    tensor = torch.from_numpy(normalized).unsqueeze(0).unsqueeze(0)

    model = UNet().to(DEVICE)
    state = torch.load(
        MODEL_PATH,
        map_location=DEVICE,
        weights_only=True
    )
    model.load_state_dict(state)
    model.eval()

    with torch.no_grad():
        logits = model(tensor)
        probabilities = torch.sigmoid(logits)[0, 0].numpy()

    predicted_mask = (probabilities >= 0.5).astype(np.uint8)
    # Resize predicted mask to the original X-ray dimensions
    original_mask = cv2.resize(
        predicted_mask,
        (original_width, original_height),
        interpolation=cv2.INTER_NEAREST
    )

    # Create red segmentation overlay
    original_bgr = cv2.cvtColor(image, cv2.COLOR_GRAY2BGR)
    highlighted = original_bgr.copy()

    highlighted[original_mask > 0] = (0, 0, 255)

    highlighted = cv2.addWeighted(
        original_bgr, 0.70,
        highlighted, 0.30,
        0
    )

    # Save overlay beside the uploaded X-ray
    overlay_path = Path(image_path).with_name(
        Path(image_path).stem + "_overlay.png"
    )

    if not cv2.imwrite(str(overlay_path), highlighted):
        raise RuntimeError("Failed to save segmentation overlay.")

    overlay_filename = overlay_path.name

    total_pixels = int(predicted_mask.size)
    mask_pixels = int(predicted_mask.sum())
    mask_coverage_percent = round(100.0 * mask_pixels / total_pixels, 4) if total_pixels > 0 else 0.0
    max_probability = round(float(probabilities.max()), 4)

    if mask_pixels > 0:
        num_labels, _, stats, _ = cv2.connectedComponentsWithStats(predicted_mask, connectivity=8)
        region_count = int(max(0, num_labels - 1))
        component_areas = stats[1:, cv2.CC_STAT_AREA] if num_labels > 1 else np.array([], dtype=np.int32)
        largest_region_pixels = int(component_areas.max()) if component_areas.size > 0 else 0
        mean_mask_probability = round(float(probabilities[predicted_mask > 0].mean()), 4)
    else:
        region_count = 0
        largest_region_pixels = 0
        mean_mask_probability = None

    tooth_axis = analyze_tooth_axis_pca(image)
    image_quality = analyze_image_quality(image)

    # This model only attempts experimental separated-instrument
    # segmentation. It does not diagnose procedural errors.
    return {
        "overlayFilename": overlay_filename,
        "maxProbability": max_probability,
        "experimentalSegmentation": {
            "model": "UNet (Experimental)",
            "target": "Separated instrument segmentation",
            "status": "Experimental",
            "overlayFilename": overlay_filename,
            "inputSize": SIZE,
            "maskPixels": mask_pixels,
            "maskCoveragePercent": mask_coverage_percent,
            "regionCount": region_count,
            "largestRegionPixels": largest_region_pixels,
            "maxProbability": max_probability,
            "meanMaskProbability": mean_mask_probability,
            "toothAxis": tooth_axis,
            "imageQuality": image_quality,
            "disclaimer": (
                f"U-Net generated an experimental segmentation mask at {SIZE}x{SIZE} resolution "
                f"(predicted pixels: {mask_pixels}, regions: {region_count}, "
                f"maximum pixel probability: {max_probability:.4f}). "
                "This output is experimental research data, not diagnostic confidence or a confirmed clinical diagnosis."
            )
        },
        "isCorrect": 0,
        "badgeText": "Clinical Diagnosis Pending",
        "riskLevel": "Pending",
        "confidence": None,
        "toothInfo": "Pending Identification",
        "diagnoses": []
    }


if __name__ == "__main__":
    try:
        if len(sys.argv) < 2:
            raise ValueError("No image path provided.")

        result = run_inference(sys.argv[1])
        print(json.dumps(result))

    except Exception as error:
        print(json.dumps({"error": str(error)}))
        sys.exit(1)
