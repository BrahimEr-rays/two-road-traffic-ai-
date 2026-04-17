# Integrate AI

This file explains, in a simple way, how to connect the trained model to this project using FastAPI.

## Idea

The web app is the simulation.

The AI model is a separate Python backend.

The web app sends traffic data to FastAPI.

FastAPI runs the model and sends back one decision:

- `keep`
- `switch`

## What your friend needs after training

After training the model, keep these files:

- model weights file, for example: `signal_model_weights.json`
- FastAPI script, for example: `main.py`

A simple project layout can be:

```text
New project/
  app.js
  index.html
  styles.css
  data/
  integrate-ai/
    README.md
  ai-backend/
    main.py
    signal_model_weights.json
```

## Where to put the model weights

Put the trained weights file inside:

```text
ai-backend/signal_model_weights.json
```

The FastAPI code will read this file when it starts.

## What data the web app sends

The JavaScript already has the traffic data in this format:

```json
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
```

This is what should be sent from `app.js` to FastAPI.

## What FastAPI should return

FastAPI should return only:

```json
{
  "action": "keep"
}
```

or

```json
{
  "action": "switch"
}
```

## Simple flow

1. The simulation gets the traffic numbers.
2. JavaScript sends them to FastAPI using `fetch()`.
3. FastAPI loads the model weights.
4. FastAPI calculates the result.
5. FastAPI sends back `keep` or `switch`.
6. JavaScript applies the action to the traffic light.

## Very simple FastAPI idea

Inside `ai-backend/main.py`, the backend will:

1. load `signal_model_weights.json`
2. receive traffic values from the frontend
3. calculate the score
4. return `keep` or `switch`

## Very simple JavaScript idea

Inside `app.js`, JavaScript will:

1. call `window.trafficSimulationAPI.getMetrics()`
2. send that data to `http://127.0.0.1:8000/predict`
3. receive the answer
4. call:

```js
window.trafficSimulationAPI.applyAction("keep")
```

or

```js
window.trafficSimulationAPI.applyAction("switch")
```

## In simple words

- `app.js` = asks the model what to do
- `FastAPI` = runs the trained model
- `signal_model_weights.json` = stores what the model learned

## Important

Your friend does not put the model weights inside `app.js`.

The better way with FastAPI is:

- keep the weights in `ai-backend/signal_model_weights.json`
- let Python read them
- let JavaScript only send inputs and receive the answer

This keeps the project cleaner and easier to understand.
