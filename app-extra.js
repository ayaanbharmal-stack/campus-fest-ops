(function () {
  const eventForm = document.getElementById("eventForm");
  const eventDate = eventForm.querySelector('[name="date"]');
  const startInput = eventForm.querySelector('[name="time"]');
  const startField = startInput.closest(".field");
  const eventError = document.createElement("div");
  eventError.className = "form-error";
  eventError.id = "eventFormError";
  eventError.setAttribute("role", "alert");
  eventError.setAttribute("aria-live", "polite");
  eventError.hidden = true;
  const endField = document.createElement("div");
  endField.className = "field";
  const endLabel = document.createElement("label");
  endLabel.textContent = "End time";
  const endInput = document.createElement("input");
  endInput.name = "endTime";
  endInput.type = "time";
  endInput.value = "18:00";
  endInput.required = true;
  endField.append(endLabel, endInput);
  startField.insertAdjacentElement("afterend", endField);
  eventForm.querySelector(".form-actions").before(eventError);

  const style = document.createElement("style");
  style.textContent = ".form-error{grid-column:1/-1;margin:0;padding:10px 12px;border:1px solid #f1b6b0;border-radius:8px;background:#fff4f2;color:#982f28;font-size:12px;line-height:1.4}.form-error[hidden]{display:none}";
  document.head.append(style);

  function localDateISO() {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }

  function setEventError(message) {
    eventError.textContent = message;
    eventError.hidden = !message;
  }

  function clockMinutes(value) {
    const match = String(value || "").trim().match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
    if (!match || Number(match[2]) > 59) return null;
    let hours = Number(match[1]);
    if (match[3]) {
      if (hours < 1 || hours > 12) return null;
      hours = (hours % 12) + (match[3].toUpperCase() === "PM" ? 12 : 0);
    } else if (hours > 23) {
      return null;
    }
    return hours * 60 + Number(match[2]);
  }

  function displayClock(totalMinutes) {
    const hour24 = Math.floor(totalMinutes / 60) % 24;
    const suffix = hour24 >= 12 ? "PM" : "AM";
    const hour12 = (hour24 % 12) || 12;
    return hour12 + ":" + String(totalMinutes % 60).padStart(2, "0") + " " + suffix;
  }

  eventDate.min = localDateISO();
  if (!eventDate.value) eventDate.value = eventDate.min;
  eventForm.addEventListener("input", function () { setEventError(""); });
  eventForm.onsubmit = function (submitEvent) {
    submitEvent.preventDefault();
    setEventError("");
    const data = new FormData(eventForm);
    const date = String(data.get("date") || "");
    const venue = String(data.get("venue") || "").trim();
    const startValue = startInput.value;
    const endValue = endInput.value;
    const start = clockMinutes(startValue);
    const end = clockMinutes(endValue);
    const today = localDateISO();
    if (!date || date < today) {
      eventDate.min = today;
      setEventError("Choose today or a future date for this event.");
      return;
    }
    if (start === null || end === null || end <= start) {
      setEventError("Choose a valid end time that is later than the start time.");
      return;
    }
    const conflict = events.find(function (existing) {
      if (existing.date !== date || String(existing.venue || "").trim().toLowerCase() !== venue.toLowerCase()) return false;
      const existingStart = clockMinutes(existing.startTime || existing.time);
      if (existingStart === null) return false;
      const existingEnd = clockMinutes(existing.endTime) || (existingStart + 60);
      return start < existingEnd && end > existingStart;
    });
    if (conflict) {
      const existingStart = clockMinutes(conflict.startTime || conflict.time);
      const existingEnd = clockMinutes(conflict.endTime) || (existingStart + 60);
      setEventError(venue + " is already booked for " + conflict.name + " from " + displayClock(existingStart) + " to " + displayClock(existingEnd) + ". Choose another time or venue.");
      return;
    }
    events.push({
      name: String(data.get("name") || "").trim(),
      date: date,
      time: displayClock(start) + "–" + displayClock(end),
      startTime: startValue,
      endTime: endValue,
      venue: venue,
      capacity: Number(data.get("capacity")),
      regs: 0,
      status: "Upcoming",
      icon: "✦",
      category: String(data.get("category") || "Other")
    });
    persist();
    eventForm.reset();
    eventDate.value = localDateISO();
    eventDate.min = eventDate.value;
    closeModal("eventModal");
    renderUpcoming();
    renderEvents();
    toast("Event created successfully");
  };

  const attendeeToolbar = document.querySelector("#attendees .toolbar");
  const importInput = document.createElement("input");
  importInput.id = "attendeeCsvFile";
  importInput.type = "file";
  importInput.accept = ".csv,text/csv";
  importInput.hidden = true;
  importInput.addEventListener("change", importAttendeesCsv);
  const importButton = document.createElement("button");
  importButton.type = "button";
  importButton.className = "btn small secondary";
  importButton.textContent = "↑ Import Google Forms CSV";
  importButton.addEventListener("click", function () { importInput.click(); });
  attendeeToolbar.insertBefore(importButton, attendeeToolbar.querySelector("button"));
  attendeeToolbar.append(importInput);
  document.querySelector("#attendees .card-sub").textContent = "Export Google Forms responses as CSV, then import here. Data stays in this browser.";

  function parseCsv(source) {
    const rows = [];
    let row = [];
    let value = "";
    let quoted = false;
    const text = String(source || "").replace(/^\uFEFF/, "");
    for (let index = 0; index < text.length; index += 1) {
      const char = text[index];
      if (quoted) {
        if (char === '"' && text[index + 1] === '"') {
          value += '"';
          index += 1;
        } else if (char === '"') {
          quoted = false;
        } else {
          value += char;
        }
      } else if (char === '"') {
        quoted = true;
      } else if (char === ",") {
        row.push(value);
        value = "";
      } else if (char === "\n" || char === "\r") {
        if (char === "\r" && text[index + 1] === "\n") index += 1;
        row.push(value);
        if (row.some(function (cell) { return cell.trim(); })) rows.push(row);
        row = [];
        value = "";
      } else {
        value += char;
      }
    }
    row.push(value);
    if (row.some(function (cell) { return cell.trim(); })) rows.push(row);
    return rows;
  }

  async function importAttendeesCsv(changeEvent) {
    const input = changeEvent.target;
    const file = input.files && input.files[0];
    if (!file) return;
    try {
      const rows = parseCsv(await file.text());
      if (rows.length < 2) {
        toast("This CSV has no attendee rows.");
        return;
      }
      const headers = rows[0].map(function (header) { return String(header || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " "); });
      const nameIndex = headers.findIndex(function (header) { return /name|attendee|participant/.test(header) && !/event|email/.test(header); });
      const emailIndex = headers.findIndex(function (header) { return /e ?mail/.test(header); });
      const eventIndex = headers.findIndex(function (header) { return /event/.test(header); });
      const ticketIndex = headers.findIndex(function (header) { return /ticket|pass type/.test(header); });
      if (nameIndex < 0 || emailIndex < 0) {
        toast("CSV needs columns for attendee name and email.");
        return;
      }
      const known = new Set(attendees.map(function (attendee) {
        return String(attendee[1] || "").trim().toLowerCase() + "|" + String(attendee[2] || "").trim().toLowerCase();
      }));
      const added = [];
      let skipped = 0;
      for (const row of rows.slice(1)) {
        const name = String(row[nameIndex] || "").trim();
        const email = String(row[emailIndex] || "").trim();
        const eventName = String(eventIndex >= 0 ? row[eventIndex] || "" : (events[0] && events[0].name) || "Campus event").trim();
        const ticket = String(ticketIndex >= 0 ? row[ticketIndex] || "" : "General").trim() || "General";
        if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          skipped += 1;
          continue;
        }
        const key = email.toLowerCase() + "|" + eventName.toLowerCase();
        if (known.has(key)) {
          skipped += 1;
          continue;
        }
        known.add(key);
        added.push([name, email, eventName, ticket, "Not arrived"]);
      }
      if (!added.length) {
        toast(skipped ? "No new attendees imported; check duplicates or missing details." : "No attendee rows found.");
        return;
      }
      const previous = attendees;
      attendees = added.concat(attendees);
      try {
        persist();
      } catch (error) {
        attendees = previous;
        toast("The browser could not save this many attendees. Try a smaller CSV.");
        return;
      }
      renderAttendees();
      toast(added.length + " attendees imported" + (skipped ? "; " + skipped + " skipped." : "."));
    } catch (error) {
      toast("Could not read this CSV file.");
    } finally {
      input.value = "";
    }
  }
})();
