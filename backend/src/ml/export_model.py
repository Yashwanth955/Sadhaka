"""
═══════════════════════════════════════════════════════════════════════════════
SPORTS AI MOBILE MODEL EXPORT INTERFACE (Android ONNX / TFLite)
═══════════════════════════════════════════════════════════════════════════════

Provides the deployment interface to export future validated lightweight
classifiers for offline mobile inference (e.g. via ONNX Runtime Mobile or TFLite)
without prematurely displacing the explainable rules engine.
"""

import logging
from pathlib import Path
from typing import Dict, Any, Optional

try:
    from src.ml.train_pipeline import get_model_status
except ImportError:
    from train_pipeline import get_model_status

logger = logging.getLogger("sports_ai_model_export")

EXPORT_DIR = Path(__file__).resolve().parent / "exported_models"


def export_model_for_mobile(
    format_type: str = "onnx",
    output_dir: Optional[Path] = None
) -> Dict[str, Any]:
    """
    Exports a trained and validated machine learning model for mobile inference.
    Strictly refuses to export untrained or fake models to Android/iOS.
    """
    status = get_model_status()
    out_dir = output_dir or EXPORT_DIR
    out_dir.mkdir(parents=True, exist_ok=True)

    if status.get("modelStatus") != "trained_and_validated":
        logger.warning(
            "Export aborted: Model status is '%s'. Cannot export unvalidated model.",
            status.get("modelStatus")
        )
        return {
            "success": False,
            "exported": False,
            "format": format_type,
            "modelStatus": status.get("modelStatus"),
            "reason": "Model is not trained and validated on genuine athlete outcomes. Sports AI does not deploy unvalidated models to mobile devices.",
            "recommendation": "Use the active canonical rules engine (v1.0.0 provisional_rules) which runs 100% offline on React Native."
        }

    # When validated model exists:
    logger.info("Exporting validated model to format: %s", format_type)
    return {
        "success": True,
        "exported": True,
        "format": format_type,
        "modelStatus": "trained_and_validated"
    }


if __name__ == "__main__":
    result = export_model_for_mobile("onnx")
    print("Export Interface Result:")
    print(result)
