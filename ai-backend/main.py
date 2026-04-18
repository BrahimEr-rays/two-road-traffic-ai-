"""
FastAPI backend for the traffic light project.

What this file does:
1. Loads the trained model weights from `signal_model_weights.json`
2. Receives traffic data from the frontend
3. Converts that traffic data into the numeric feature order used by the model
4. Calculates logistic regression probability
5. Returns one decision to the frontend: `keep` or `switch`

This file is written in one place on purpose so it is easy to study.
It also uses a Python class so it matches an OOP style.

How to run:
1. Install packages:
   pip install fastapi uvicorn
2. From the project folder run:
   uvicorn ai-backend.main:app --reload

Default backend URL:
http://127.0.0.1:8000

Important:
- The frontend should call `/predict` every 3 seconds
- The backend does not push by itself
- The frontend sends the current simulation state
- The backend returns the next action
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field


# We keep the weights file in the project root.
# `main.py` is inside `ai-backend/`, so parent.parent points to the project folder.
PROJECT_ROOT = Path(__file__).resolve().parent.parent
WEIGHTS_PATH = PROJECT_ROOT / "signal_model_weights.json"


class LaneMetrics(BaseModel):
    """
    Data for one road direction.

    Example:
    {
      "waitingCars": 2,
      "approachingCars": 5,
      "totalWaitingTime": 8.4
    }
    """

    waitingCars: int = Field(ge=0)
    approachingCars: int = Field(ge=0)
    totalWaitingTime: float = Field(ge=0)


class PredictionRequest(BaseModel):
    """
    This is exactly what the frontend should send to the backend.

    The frontend can collect this from:
    window.trafficSimulationAPI.getMetrics()
    """

    northSouth: LaneMetrics
    eastWest: LaneMetrics
    currentGreen: Literal["northSouth", "eastWest"]
    greenElapsedTime: float = Field(ge=0)


class PredictionResponse(BaseModel):
    """
    This is what the backend returns to the frontend.

    The frontend mainly needs `action`.
    `score` is the logistic probability (0 to 1).
    """

    action: Literal["keep", "switch"]
    score: float
    threshold: float


class SignalModelService:
    """
    OOP class that handles model logic.

    Responsibilities:
    - load model weights
    - build the feature vector
    - calculate logistic probability
    - convert the probability into keep/switch
    """

    def __init__(self, weights_path: Path) -> None:
        self.weights_path = weights_path
        self.feature_order: list[str] = []
        self.intercept: float = 0.0
        self.coefficients: list[float] = []
        self.threshold: float = 0.5
        self.load_weights()

    def load_weights(self) -> None:
        """Load model information from the JSON file."""
        if not self.weights_path.exists():
            raise FileNotFoundError(
                f"Model weights file not found at: {self.weights_path}"
            )

        raw = json.loads(self.weights_path.read_text(encoding="utf-8"))
        self.feature_order = raw.get("feature_order", [])
        self.intercept = float(raw.get("intercept", 0.0))
        self.coefficients = [float(value) for value in raw.get("coefficients", [])]
        self.threshold = float(raw.get("threshold", 0.5))

        if not self.feature_order or not self.coefficients:
            raise ValueError("Weights file is missing feature_order or coefficients.")

        if len(self.feature_order) != len(self.coefficients):
            raise ValueError("feature_order and coefficients length do not match.")

    def build_feature_map(self, payload: PredictionRequest) -> dict[str, float]:
        """
        Convert frontend JSON into numeric features used by the model.

        Mapping used:
        - ns_waiting_cars
        - ns_approaching_cars
        - ns_total_waiting_time
        - ew_waiting_cars
        - ew_approaching_cars
        - ew_total_waiting_time
        - current_green_is_ns
        - green_elapsed_time
        """

        return {
            "ns_waiting_cars": float(payload.northSouth.waitingCars),
            "ns_approaching_cars": float(payload.northSouth.approachingCars),
            "ns_total_waiting_time": float(payload.northSouth.totalWaitingTime),
            "ew_waiting_cars": float(payload.eastWest.waitingCars),
            "ew_approaching_cars": float(payload.eastWest.approachingCars),
            "ew_total_waiting_time": float(payload.eastWest.totalWaitingTime),
            "current_green_is_ns": 1.0 if payload.currentGreen == "northSouth" else 0.0,
            "green_elapsed_time": float(payload.greenElapsedTime),
        }

    def build_feature_vector(self, payload: PredictionRequest) -> list[float]:
        """Return features in the exact order expected by the trained model."""
        feature_map = self.build_feature_map(payload)

        try:
            return [feature_map[name] for name in self.feature_order]
        except KeyError as error:
            raise ValueError(f"Missing feature mapping for: {error}") from error

    def calculate_score(self, payload: PredictionRequest) -> float:
        """Linear score z = intercept + sum(weight * feature)."""
        feature_vector = self.build_feature_vector(payload)
        score = self.intercept

        for coefficient, feature_value in zip(self.coefficients, feature_vector):
            score += coefficient * feature_value

        return float(score)

    def calculate_probability(self, payload: PredictionRequest) -> float:
        """Logistic probability p = 1 / (1 + exp(-z))."""
        score = self.calculate_score(payload)
        return 1.0 / (1.0 + math.exp(-score))

    def predict_action(self, payload: PredictionRequest) -> PredictionResponse:
        """
        Convert the probability into a final action.

        Rule:
        - probability >= threshold -> switch
        - probability < threshold -> keep
        """

        probability = self.calculate_probability(payload)
        action: Literal["keep", "switch"] = "switch" if probability >= self.threshold else "keep"

        return PredictionResponse(
            action=action,
            score=round(probability, 6),
            threshold=self.threshold,
        )


# Create the FastAPI app
app = FastAPI(
    title="Traffic Signal Model API",
    description="Backend API that predicts keep/switch for the traffic light simulation.",
    version="1.0.0",
)


# Allow the frontend page to talk to this backend during local development.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


try:
    model_service = SignalModelService(WEIGHTS_PATH)
except Exception as error:
    # We keep startup errors visible.
    model_service = None
    startup_error = str(error)
else:
    startup_error = ""


@app.get("/")
def root() -> dict[str, str]:
    """
    Simple welcome route.
    Useful to test if the backend is running.
    """

    return {"message": "Traffic Signal Model API is running."}


@app.get("/health")
def health() -> dict[str, str]:
    """
    Health route.
    Tells us whether the backend and weights file loaded correctly.
    """

    if model_service is None:
        return {"status": "error", "message": startup_error}

    return {"status": "ok", "message": "Model loaded successfully."}


@app.post("/predict", response_model=PredictionResponse)
def predict(payload: PredictionRequest) -> PredictionResponse:
    """
    Main prediction route.

    What the frontend sends:
    {
      "northSouth": {
        "waitingCars": 2,
        "approachingCars": 5,
        "totalWaitingTime": 8.4
      },
      "eastWest": {
        "waitingCars": 4,
        "approachingCars": 3,
        "totalWaitingTime": 12.1
      },
      "currentGreen": "northSouth",
      "greenElapsedTime": 9.6
    }

    What the backend returns:
    {
      "action": "keep",
      "score": 0.412345,
      "threshold": 0.5
    }
    """

    if model_service is None:
      raise HTTPException(status_code=500, detail=f"Model failed to load: {startup_error}")

    try:
        return model_service.predict_action(payload)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
