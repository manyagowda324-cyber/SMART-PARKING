require("dotenv").config();
const mongoose = require("mongoose");
const ParkingSlot = require("./models/ParkingSlot");

const places = [
  { name: "Mysuru City Bus Stand", address: "Mysuru City Bus Stand, Mysuru, Karnataka", category: "Bus Stand", lat: 12.3052, lng: 76.6547 },
  { name: "Mysore Palace", address: "Mysore Palace, Sayyaji Rao Road, Mysuru, Karnataka", category: "Tourist Place", lat: 12.3052, lng: 76.6552 },
  { name: "Mall of Mysore", address: "Mall of Mysore, MG Road, Mysuru, Karnataka", category: "Mall", lat: 12.2968, lng: 76.6570 },
  { name: "Forum Centre City", address: "Forum Centre City, Hyder Ali Road, Mysuru, Karnataka", category: "Shopping Complex", lat: 12.3190, lng: 76.6437 },
  { name: "JSS Hospital", address: "JSS Hospital, M.G. Road, Mysuru, Karnataka", category: "Hospital", lat: 12.3030, lng: 76.6530 },
  { name: "Apollo BGS Hospitals", address: "Apollo BGS Hospitals, Adichunchanagiri Road, Mysuru, Karnataka", category: "Hospital", lat: 12.2882, lng: 76.6215 },
  { name: "Kuvempunagar Shopping Area", address: "Kuvempunagar, Mysuru, Karnataka", category: "Shopping Complex", lat: 12.2788, lng: 76.6208 },
  { name: "St. Joseph's Central School", address: "St. Joseph's Central School, Vijayanagar, Mysuru, Karnataka", category: "School", lat: 12.3362, lng: 76.6088 }
];

async function run() {
  await mongoose.connect(process.env.MONGODB_URI);
  await ParkingSlot.deleteMany({});
  const docs = [];
  places.forEach((p, i) => {
    for (let n = 1; n <= 4; n++) {
      docs.push({
        slotCode: `MY-${String(i + 1).padStart(2, "0")}-${String(n).padStart(2, "0")}`,
        locationName: p.name, address: p.address, category: p.category,
        latitude: p.lat + (n - 2.5) * 0.00018,
        longitude: p.lng + (n - 2.5) * 0.00018,
        status: "VACANT"
      });
    }
  });
  await ParkingSlot.insertMany(docs);
  console.log(`Seeded ${docs.length} demo parking slots at ${places.length} Mysuru locations.`);
  await mongoose.disconnect();
}
run().catch(err => { console.error(err); process.exit(1); });
