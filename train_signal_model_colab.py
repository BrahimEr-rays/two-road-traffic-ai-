"""
Colab-friendly training script for the traffic signal project.

How to use in Google Colab:
1. Upload this file.
2. Upload `traffic_signal_dataset.csv`.
3. Run:
   !pip install pandas scikit-learn
4. Then run:
   !python train_signal_model_colab.py

The script trains a simple linear regression model for the binary action:
- keep = 0
- switch = 1

It also exports the learned weights to `signal_model_weights.json`.
"""

from __future__ import annotations

import json
from pathlib import Path

import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import mean_absolute_error
from sklearn.model_selection import train_test_split


DATASET_PATH = Path("traffic_signal_dataset.csv")
OUTPUT_PATH = Path("signal_model_weights.json")


def load_dataset(path: Path) -> pd.DataFrame:
    if not path.exists():
      raise FileNotFoundError(
          f"Dataset file not found: {path}. Upload traffic_signal_dataset.csv to the same Colab folder."
      )

    df = pd.read_csv(path)
    required_columns = {
        "ns_waiting_cars",
        "ns_approaching_cars",
        "ns_total_waiting_time",
        "ew_waiting_cars",
        "ew_approaching_cars",
        "ew_total_waiting_time",
        "current_green",
        "green_elapsed_time",
        "action",
    }

    missing = required_columns.difference(df.columns)
    if missing:
        raise ValueError(f"Dataset is missing columns: {sorted(missing)}")

    return df


def prepare_features(df: pd.DataFrame) -> tuple[pd.DataFrame, pd.Series, list[str]]:
    encoded = df.copy()
    encoded["current_green_is_ns"] = (encoded["current_green"] == "northSouth").astype(int)
    encoded["action_switch"] = (encoded["action"] == "switch").astype(int)

    feature_columns = [
        "ns_waiting_cars",
        "ns_approaching_cars",
        "ns_total_waiting_time",
        "ew_waiting_cars",
        "ew_approaching_cars",
        "ew_total_waiting_time",
        "current_green_is_ns",
        "green_elapsed_time",
    ]

    x = encoded[feature_columns]
    y = encoded["action_switch"]
    return x, y, feature_columns


def evaluate_predictions(predictions, targets) -> tuple[float, float]:
    mae = mean_absolute_error(targets, predictions)
    predicted_labels = (predictions >= 0.5).astype(int)
    accuracy = (predicted_labels == targets).mean()
    return mae, float(accuracy)


def export_model(model: LogisticRegression, feature_columns: list[str], output_path: Path) -> None:
    artifact = {
        "model_type": "Logistic_regression_binary_threshold",
        "threshold": 0.5,
        "feature_order": feature_columns,
        "intercept": float(model.intercept_),
        "coefficients": [float(value) for value in model.coef_],
    }

    output_path.write_text(json.dumps(artifact, indent=2), encoding="utf-8")


def main() -> None:
    df = load_dataset(DATASET_PATH)
    x, y, feature_columns = prepare_features(df)

    x_train, x_test, y_train, y_test = train_test_split(
        x,
        y,
        test_size=0.2,
        random_state=42,
        shuffle=True,
        stratify=y,
    )

    model = LogisticRegression()
    model.fit(x_train, y_train)

    train_predictions = model.predict(x_train)
    test_predictions = model.predict(x_test)

    train_mae, train_accuracy = evaluate_predictions(train_predictions, y_train.to_numpy())
    test_mae, test_accuracy = evaluate_predictions(test_predictions, y_test.to_numpy())

    print("Training finished")
    print(f"Rows: {len(df)}")
    print(f"Train MAE: {train_mae:.4f}")
    print(f"Test MAE: {test_mae:.4f}")
    print(f"Train accuracy: {train_accuracy:.4f}")
    print(f"Test accuracy: {test_accuracy:.4f}")
    print()
    print("Intercept:")
    print(float(model.intercept_))
    print()
    print("Coefficients:")
    for feature_name, coefficient in zip(feature_columns, model.coef_):
        print(f"  {feature_name}: {float(coefficient):.6f}")

    export_model(model, feature_columns, OUTPUT_PATH)
    print()
    print(f"Saved model weights to: {OUTPUT_PATH}")


if __name__ == "__main__":
    main()
