# Traffic Light Simulation

This project is a browser-based traffic intersection simulation made for a school project.

The goal of this part of the project is to simulate a real-looking two-road intersection.

## What the simulation shows

The app shows:

- one `North-South` road
- one `East-West` road
- traffic lights for both directions
- cars arriving randomly from both sides
- cars slowing down, stopping, queueing, and moving again based on the traffic light

The screen is divided into two main parts:

- left side: the road and live traffic simulation
- right side: traffic information, signal state, and controls

## How the roads work

There are two traffic directions in the simulation:

- `North-South`
- `East-West`

Only one direction should move through the intersection at a time.

If one side has green:

- cars on that side continue moving
- cars on the other side slow down when they get close to the stop line
- cars on the red side stop before the intersection and form a queue

Cars do not stop in the middle of the road when they are still far away. They slow down only when they approach the traffic light area.

## How cars move

Each car:

- appears from outside the screen
- moves toward the intersection
- follows the car in front of it
- keeps a safe gap
- slows down if the light is red
- goes through the intersection if the light is green
- disappears only after it fully leaves the scene

This makes the traffic look more natural and easier to understand.

## Random traffic

Cars are generated at random times from all four directions:

- north
- south
- east
- west

The timing is random so the road does not look repetitive.

There is also a traffic intensity slider in the controls:

- lower value = fewer cars
- higher value = more cars

## Waiting and queueing

When a car cannot move because of the red light or a queue in front of it:

- it becomes a waiting car
- its waiting time starts increasing

The simulation counts this information for both main directions:

- how many cars are waiting
- how many cars are approaching
- total waiting time
- average waiting time

These values are shown on the right side of the app.

## Signal state

The app also shows the current traffic signal state:

- which direction currently has green
- how long that green has been active
- the current decision reason (fixed timer, AI, or manual override)

This helps the team understand what is happening at each moment in the simulation.

## How the AI decision works (short explanation)

The AI backend uses logistic regression to decide between `keep` and `switch`.

It follows these steps:

1. It receives the current traffic metrics from the simulation.
2. It builds a feature vector in a fixed order.
3. It computes a linear score:

	$z = b + w_1x_1 + w_2x_2 + ... + w_nx_n$

4. It converts that score to probability using the sigmoid function:

	$p = \frac{1}{1 + e^{-z}}$

5. It compares probability with the threshold (usually `0.5`):
	- if `p >= 0.5`, action is `switch`
	- if `p < 0.5`, action is `keep`

So even if the old raw score `z` is negative, that can still be normal. The final decision is based on probability `p`, not directly on raw score.

For presentation to a teacher, the most important number to report is `p` (the probability), and then briefly mention that `z` is the intermediate score used to compute `p`.

## Controls

The controls allow you to:

- change traffic intensity
- turn AI mode on or off
- switch the signal manually

These controls are useful for testing different traffic situations.

## Small incident behavior

The simulation can also create a temporary slowdown inside the intersection.

This is used to represent a simple incident or risky moment after the traffic light, where one car slows down for a short time.

It is only a small simulation effect to make the traffic scene feel less perfect and more realistic.

## Files

- `index.html`: page structure
- `styles.css`: layout and visual design
- `app.js`: simulation logic, car movement, traffic lights, and controls

## How to run

Open `index.html` in a browser.

## Summary

In simple words, this project currently does three main things:

1. simulates cars arriving and moving through a two-road intersection
2. shows how traffic lights affect vehicle movement and waiting
3. provides live traffic data and controls for testing the system

This simulation is the base of the full project.
