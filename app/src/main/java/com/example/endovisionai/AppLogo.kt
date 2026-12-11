package com.example.endovisionai

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke

@Composable
fun AppLogo(modifier: Modifier = Modifier, color: Color) {
    Canvas(modifier = modifier) {
        val strokeWidthValue = size.minDimension * 0.02f // Responsive stroke width
        val center = this.center
        val radius = size.minDimension * 0.38f

        // 1. Draw Circular Arrows
        val topPath = Path().apply {
            addArc(Rect(center.x - radius, center.y - radius, center.x + radius, center.y + radius), 195f, 130f)
        }
        drawPath(topPath, color, style = Stroke(width = strokeWidthValue, cap = StrokeCap.Round))
        drawArrowHead(this, center, radius, 335f, color, strokeWidthValue)

        val bottomPath = Path().apply {
            addArc(Rect(center.x - radius, center.y - radius, center.x + radius, center.y + radius), 15f, 130f)
        }
        drawPath(bottomPath, color, style = Stroke(width = strokeWidthValue, cap = StrokeCap.Round))
        drawArrowHead(this, center, radius, 155f, color, strokeWidthValue)

        // 2. Draw Tooth (Center)
        val tW = radius * 0.85f
        val tH = radius * 1.05f
        val toothPath = Path().apply {
            val left = center.x - tW / 2
            val right = center.x + tW / 2
            val top = center.y - tH / 2
            val bottom = center.y + tH / 2
            moveTo(center.x, top + tH * 0.15f)
            cubicTo(center.x - tW * 0.2f, top, left, top + tH * 0.05f, left, center.y - tH * 0.1f)
            cubicTo(left, center.y + tH * 0.35f, center.x - tW * 0.15f, bottom, center.x - tW * 0.08f, bottom - tH * 0.05f)
            lineTo(center.x + tW * 0.08f, bottom - tH * 0.05f)
            cubicTo(center.x + tW * 0.15f, bottom, right, center.y + tH * 0.35f, right, center.y - tH * 0.1f)
            cubicTo(right, top + tH * 0.05f, center.x + tW * 0.2f, top, center.x, top + tH * 0.15f)
            close()
        }
        drawPath(toothPath, color, style = Stroke(width = strokeWidthValue * 1.3f, cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

private fun drawArrowHead(
    scope: androidx.compose.ui.graphics.drawscope.DrawScope,
    center: Offset,
    radius: Float,
    angleDegrees: Float,
    color: Color,
    strokeWidth: Float
) {
    val angleRad = Math.toRadians(angleDegrees.toDouble())
    val tipX = (center.x + radius * Math.cos(angleRad)).toFloat()
    val tipY = (center.y + radius * Math.sin(angleRad)).toFloat()
    val headSize = radius * 0.22f
    val baseAngle = angleRad + (Math.PI / 2)
    val p1X = (tipX - headSize * Math.cos(baseAngle - Math.toRadians(35.0))).toFloat()
    val p1Y = (tipY - headSize * Math.sin(baseAngle - Math.toRadians(35.0))).toFloat()
    val p2X = (tipX - headSize * Math.cos(baseAngle + Math.toRadians(35.0))).toFloat()
    val p2Y = (tipY - headSize * Math.sin(baseAngle + Math.toRadians(35.0))).toFloat()
    scope.drawLine(color, Offset(tipX, tipY), Offset(p1X, p1Y), strokeWidth, StrokeCap.Round)
    scope.drawLine(color, Offset(tipX, tipY), Offset(p2X, p2Y), strokeWidth, StrokeCap.Round)
}
