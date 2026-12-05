require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const User = require("./models/User");
const ParkingSlot = require("./models/ParkingSlot");
const Reservation = require("./models/Reservation");
const Notification = require("./models/Notification");
const auth = require("./middleware/auth");

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static("public"));

const PORT = process.env.PORT || 3000;

function makeToken(user) {
  return jwt.sign({ id: user._id, email: user.email, username: user.username },
    process.env.JWT_SECRET, { expiresIn: "7d" });
}

async function notify(userId, email, title, message, type = "INFO") {
  await Notification.create({ user: userId || null, email: email || "", title, message, type });
}

app.get("/api/health", (req, res) => res.json({ ok: true, database: mongoose.connection.name }));

app.post("/api/auth/register", async (req, res) => {
  try {
    const { username, email, password } = req.body;
    if (!username || !email || !password) return res.status(400).json({ message: "Enter username, email and password." });
    if (password.length < 6) return res.status(400).json({ message: "Password must contain at least 6 characters." });

    const cleanEmail = email.toLowerCase().trim();
    if (await User.findOne({ email: cleanEmail })) return res.status(409).json({ message: "This email is already registered. Please log in." });

    const hashed = await bcrypt.hash(password, 12);
    const user = await User.create({ username: username.trim(), email: cleanEmail, password: hashed });
    await notify(user._id, user.email, "Welcome to ParkAI", "Your account was created successfully.", "SUCCESS");
    res.status(201).json({ token: makeToken(user), user: { id: user._id, username: user.username, email: user.email } });
  } catch (err) {
    res.status(500).json({ message: "Registration failed.", error: err.message });
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const email = (req.body.email || "").toLowerCase().trim();
    const password = req.body.password || "";
    const user = await User.findOne({ email });
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ message: "Incorrect email or password." });
    }
    res.json({ token: makeToken(user), user: { id: user._id, username: user.username, email: user.email } });
  } catch (err) {
    res.status(500).json({ message: "Login failed.", error: err.message });
  }
});

app.get("/api/me", auth, async (req, res) => {
  const user = await User.findById(req.user.id).select("username email");
  if (!user) return res.status(404).json({ message: "User not found." });
  res.json(user);
});

app.get("/api/slots", async (req, res) => {
  try {
    const filter = {};
    if (req.query.status && req.query.status !== "ALL") filter.status = req.query.status;
    if (req.query.category && req.query.category !== "ALL") filter.category = req.query.category;
    if (req.query.search) filter.$or = [
      { locationName: { $regex: req.query.search, $options: "i" } },
      { address: { $regex: req.query.search, $options: "i" } },
      { slotCode: { $regex: req.query.search, $options: "i" } }
    ];
    const slots = await ParkingSlot.find(filter).sort({ locationName: 1, slotCode: 1 }).lean();
    res.json(slots);
  } catch (err) { res.status(500).json({ message: "Could not load parking slots.", error: err.message }); }
});

app.get("/api/summary", async (req, res) => {
  const counts = await ParkingSlot.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]);
  const summary = { total: 0, VACANT: 0, RESERVED: 0, OCCUPIED: 0, EMPTY: 0 };
  counts.forEach(x => { summary[x._id] = x.count; summary.total += x.count; });
  res.json(summary);
});

// Atomic booking: only one request can change a VACANT slot to RESERVED.
// A second simultaneous request cannot match the same slot.
app.post("/api/reservations", auth, async (req, res) => {
  try {
    const { slotId, vehicleNumber } = req.body;
    if (!slotId || !vehicleNumber || !vehicleNumber.trim()) {
      return res.status(400).json({ message: "Choose a slot and enter your vehicle number." });
    }
    const user = await User.findById(req.user.id);
    if (!user) return res.status(401).json({ message: "Please log in again." });

    const slot = await ParkingSlot.findOneAndUpdate(
      { _id: slotId, status: "VACANT" },
      { $set: { status: "RESERVED", reservedBy: user._id, reservedByName: user.username,
        vehicleNumber: vehicleNumber.trim().toUpperCase(), updatedAt: new Date() } },
      { new: true }
    );

    if (!slot) {
      const existing = await ParkingSlot.findById(slotId);
      const reason = !existing ? "Parking slot not found." :
        existing.status === "RESERVED" ? "This parking slot is already RESERVED." :
        existing.status === "OCCUPIED" ? "A vehicle is already PARKED in this slot." :
        "This parking slot is not currently available.";
      await notify(user._id, user.email, "Booking blocked", reason + " Please select another VACANT slot.", "WARNING");
      return res.status(409).json({ message: reason + " Please select another VACANT slot.", conflict: true });
    }

    const reservation = await Reservation.create({
      user: user._id, username: user.username, email: user.email, slot: slot._id,
      slotCode: slot.slotCode, locationName: slot.locationName,
      vehicleNumber: vehicleNumber.trim().toUpperCase(), status: "RESERVED"
    });
    slot.reservationId = reservation._id;
    await slot.save();

    await notify(user._id, user.email, "Parking reserved",
      `${slot.slotCode} at ${slot.locationName} is reserved for vehicle ${reservation.vehicleNumber}.`, "SUCCESS");
    res.status(201).json({ message: "Parking slot reserved successfully.", reservation, slot });
  } catch (err) { res.status(500).json({ message: "Reservation failed.", error: err.message }); }
});

app.get("/api/my-reservations", auth, async (req, res) => {
  const rows = await Reservation.find({ user: req.user.id }).sort({ createdAt: -1 }).lean();
  res.json(rows);
});

app.post("/api/reservations/:id/park", auth, async (req, res) => {
  try {
    const reservation = await Reservation.findOne({ _id: req.params.id, user: req.user.id, status: "RESERVED" });
    if (!reservation) return res.status(404).json({ message: "Active reservation not found." });
    const slot = await ParkingSlot.findOneAndUpdate(
      { _id: reservation.slot, status: "RESERVED", reservedBy: req.user.id },
      { $set: { status: "OCCUPIED", updatedAt: new Date() } }, { new: true }
    );
    if (!slot) return res.status(409).json({ message: "Slot status changed. Refresh and try again." });
    reservation.status = "OCCUPIED";
    reservation.parkedAt = new Date();
    await reservation.save();
    await notify(req.user.id, req.user.email, "Vehicle parked", `${slot.slotCode} is now marked OCCUPIED.`, "SUCCESS");
    res.json({ message: "Vehicle marked as parked.", reservation });
  } catch (err) { res.status(500).json({ message: "Could not update parking status.", error: err.message }); }
});

app.post("/api/reservations/:id/release", auth, async (req, res) => {
  try {
    const reservation = await Reservation.findOne({
      _id: req.params.id, user: req.user.id, status: { $in: ["RESERVED", "OCCUPIED"] }
    });
    if (!reservation) return res.status(404).json({ message: "Active reservation not found." });
    const slot = await ParkingSlot.findOneAndUpdate(
      { _id: reservation.slot, reservedBy: req.user.id, status: { $in: ["RESERVED", "OCCUPIED"] } },
      { $set: { status: "VACANT", reservedBy: null, reservedByName: null, vehicleNumber: null,
        reservationId: null, updatedAt: new Date() } }, { new: true }
    );
    if (!slot) return res.status(409).json({ message: "Slot could not be released. Refresh the page." });
    reservation.status = "COMPLETED";
    reservation.releasedAt = new Date();
    await reservation.save();
    await notify(req.user.id, req.user.email, "Parking released", `${slot.slotCode} is now VACANT and available.`, "SUCCESS");
    res.json({ message: "Parking slot released successfully.", reservation });
  } catch (err) { res.status(500).json({ message: "Could not release slot.", error: err.message }); }
});

app.get("/api/notifications", auth, async (req, res) => {
  const items = await Notification.find({ user: req.user.id }).sort({ createdAt: -1 }).limit(30).lean();
  res.json(items);
});

app.patch("/api/notifications/read", auth, async (req, res) => {
  await Notification.updateMany({ user: req.user.id }, { $set: { read: true } });
  res.json({ message: "Notifications marked as read." });
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ message: "Unexpected server error." });
});

mongoose.connect(process.env.MONGODB_URI)
  .then(() => {
    console.log("MongoDB connected:", mongoose.connection.name);
    app.listen(PORT, () => console.log(`ParkAI running at http://localhost:${PORT}`));
  })
  .catch(err => {
    console.error("MongoDB connection failed:", err.message);
    process.exit(1);
  });
