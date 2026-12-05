# ParkAI – Very Smart AI Parking Management System

## Technology
- Frontend: HTML, CSS, JavaScript
- Backend: Node.js + Express
- Database: MongoDB (view/manage it using MongoDB Compass)
- Map: Leaflet + OpenStreetMap
- Authentication: bcrypt password hashing + JWT

## 1. Install the software
Install:
1. Node.js LTS: https://nodejs.org/
2. MongoDB Community Server: https://www.mongodb.com/try/download/community
3. MongoDB Compass: https://www.mongodb.com/products/tools/compass
4. Visual Studio Code: https://code.visualstudio.com/

## 2. Open the project in VS Code
Extract the ZIP file. In VS Code choose File > Open Folder and select `very-smart-ai-parking`.

Open Terminal > New Terminal.

Run:
```bash
npm install
```

## 3. Configure MongoDB
Start the MongoDB Server service in Windows if it is not already running.

In MongoDB Compass, connect with:
```text
mongodb://127.0.0.1:27017
```

In the project root, make a copy of `.env.example` and rename the copy to `.env`.
Keep the local connection line:
```text
MONGODB_URI=mongodb://127.0.0.1:27017/very_smart_ai_parking
```
Change JWT_SECRET to a long random private value. Do not share your `.env` file.

## 4. Insert famous-place demo parking slots
In the VS Code terminal:
```bash
npm run seed
```
This creates 32 sample parking slots across eight demo locations in Mysuru. These are sample project records, not live feeds from actual parking operators or sensors.

## 5. Start the website
```bash
npm start
```
Open:
```text
http://localhost:3000
```
Do not open `index.html` directly. Open the localhost address so the API works.

## 6. See your database in MongoDB Compass
Refresh Compass. Open database:
`very_smart_ai_parking`

Collections created when used:
- `users` – registered user details (passwords are hashed)
- `parkingslots` – location, coordinates, slot code and status
- `reservations` – user, vehicle, slot and booking history
- `notifications` – booking success and conflict alerts

## 7. Demonstrate the project
1. Register a new account using username, email and password.
2. Log in.
3. Search a famous place such as Mall of Mysore or Mysuru City Bus Stand.
4. Select a VACANT slot and enter a vehicle number.
5. Open My Reservations. Click Mark as parked. The slot changes to OCCUPIED.
6. Click Release slot. It becomes VACANT again.
7. Log out and register/login as a second user.
8. Try booking a slot already RESERVED or OCCUPIED. The server rejects the request and creates a warning notification for the logged-in user.
9. Open MongoDB Compass and show the changed documents in `parkingslots`, `reservations`, and `notifications`.

## Status meanings
- VACANT: Available for a new reservation.
- RESERVED: Booked by a user; not available to others.
- OCCUPIED: User has marked the vehicle as parked.
- EMPTY: Inactive/unconfigured slot record; not available for booking.

## Database trigger / concurrency explanation
A local standalone MongoDB Community Server does not offer the same built-in database triggers as MySQL. This project uses an atomic `findOneAndUpdate` condition:
```javascript
{ _id: slotId, status: "VACANT" }
```
Only one request can change the matching slot from VACANT to RESERVED. If another user tries at the same time or after it is reserved, no document matches; the server rejects the booking and writes a warning into `notifications`. This is the core duplicate-booking protection and is stronger than checking status in the browser alone.

For a true MongoDB Atlas Trigger:
1. Deploy/use a MongoDB Atlas cluster and connect the app using its Atlas connection string.
2. In Atlas open Triggers > Add Trigger.
3. Choose Database Trigger, select the `very_smart_ai_parking` database and `parkingslots` collection.
4. Choose update events and enable the full document option.
5. Add a trigger function that inspects the changed status and writes an audit/notification document to the `notifications` collection. Keep the atomic booking guard in the application; the trigger is for reacting to database changes, not for preventing simultaneous bookings.

## Important project limitations
- The seeded place names and coordinates are demo data. They do not prove that a real parking bay is vacant. For actual live occupancy, connect IoT parking sensors, camera/edge detection, or a verified parking operator API.
- The map shows seeded sample coordinates and browser geolocation when permission is granted.
- “AI” in this academic prototype means smart search, location/status aggregation and availability-based parking discovery. A genuine prediction model needs historical occupancy/time data and should be added as a separate trained model.
- Do not use real customer passwords or sensitive information for the classroom demo.
