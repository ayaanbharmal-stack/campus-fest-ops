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
  // Keep event status tied to the real local date and time.
  function eventWindow(event) {
    const startMinutes = clockMinutes(event.startTime || event.time);
    if (startMinutes === null) return null;
    const endMinutes = clockMinutes(event.endTime) || startMinutes + 60;
    const start = new Date(event.date + "T00:00:00");
    start.setMinutes(startMinutes);
    const end = new Date(event.date + "T00:00:00");
    end.setMinutes(endMinutes);
    return { start, end };
  }
  function currentEventStatus(event) {
    const window = eventWindow(event);
    if (!window) return event.status || "Upcoming";
    const now = new Date();
    if (now >= window.end) return "Completed";
    if (now >= window.start) return "In progress";
    return "Upcoming";
  }
  function statusTone(status) {
    return status === "In progress" ? "green" : status === "Completed" ? "purple" : "orange";
  }

  const eventDetail = document.createElement("div");
  eventDetail.className = "modal-backdrop";
  eventDetail.id = "eventDetailModal";
  eventDetail.innerHTML = '<div class="modal"><div class="modal-head"><h2 id="eventDetailTitle">Event details</h2><button class="close" type="button" aria-label="Close" data-close-event-detail>×</button></div><div id="eventDetailBody"></div><div class="form-actions"><button class="btn secondary" type="button" data-close-event-detail>Close</button><button class="btn" type="button" id="deleteEventButton" style="background:#bd453c">Delete event</button></div></div>';
  document.body.append(eventDetail);
  eventDetail.querySelectorAll("[data-close-event-detail]").forEach(button => button.addEventListener("click", () => closeModal("eventDetailModal")));
  let selectedEventIndex = -1;
  function openEventDetails(index) {
    const event = events[index];
    if (!event) return;
    selectedEventIndex = index;
    const status = currentEventStatus(event);
    const date = niceDate(event.date).full;
    document.getElementById("eventDetailTitle").textContent = event.name;
    document.getElementById("eventDetailBody").innerHTML = `<p><strong>Date:</strong> ${date}</p><p><strong>Time:</strong> ${event.time}</p><p><strong>Venue:</strong> ${event.venue}</p><p><strong>Status:</strong> <span class="tag ${statusTone(status)}">${status}</span></p><p><strong>Registrations:</strong> ${event.regs} / ${event.capacity}</p>`;
    openModal("eventDetailModal");
  }
  function deleteEvent() {
    const event = events[selectedEventIndex];
    if (!event || !window.confirm(`Delete “${event.name}”? Its attendee registrations for this event will also be removed.`)) return;
    events.splice(selectedEventIndex, 1);
    attendees = attendees.filter(attendee => attendee[2] !== event.name);
    persist();
    closeModal("eventDetailModal");
    renderEvents(); renderUpcoming(); renderAttendees();
    toast("Event and its registrations deleted");
  }
  document.getElementById("deleteEventButton").addEventListener("click", deleteEvent);

  renderEvents = function () {
    const query = (document.getElementById("eventSearch")?.value || "").toLowerCase();
    const filter = document.getElementById("eventFilter")?.value || "all";
    const list = events.map((event, index) => ({ event, index, status: currentEventStatus(event) }))
      .filter(row => row.event.name.toLowerCase().includes(query) && (filter === "all" || row.status === filter));
    document.getElementById("eventCards").innerHTML = list.map(({ event, index, status }) => {
      const date = niceDate(event.date);
      return `<div class="card event-card"><div class="event-card-top"><div class="event-color">${event.icon || "✦"}</div><span class="tag ${statusTone(status)}">${status}</span></div><h3>${event.name}</h3><p>${date.full} · ${event.time}</p><p style="margin-top:5px">⌂ &nbsp;${event.venue}</p><div style="font-size:10px;color:#73786f;margin-top:13px">${event.regs} / ${event.capacity} registrations</div><div class="capacity" style="width:100%"><span style="width:${Math.min(100, event.regs / event.capacity * 100)}%"></span></div><div class="event-card-foot"><span>${event.category || "Campus event"}</span><button class="link-btn" type="button" data-manage-event="${index}">Manage →</button></div></div>`;
    }).join("") || '<div class="card empty">No events match your search.</div>';
    document.getElementById("eventCards").querySelectorAll("[data-manage-event]").forEach(button => button.addEventListener("click", () => openEventDetails(Number(button.dataset.manageEvent))));
    document.getElementById("eventBadge").textContent = events.length;
  };
  renderUpcoming = function () {
    const list = events.slice().sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4);
    document.getElementById("upcomingList").innerHTML = list.map(event => {
      const date = niceDate(event.date), status = currentEventStatus(event);
      return `<div class="event-row"><div class="event-date"><b>${date.day}</b><span>${date.month}</span></div><div><h4>${event.name} <span class="tag ${statusTone(status)}">${status}</span></h4><p>${event.time} · ${event.venue}</p><div class="capacity"><span style="width:${Math.min(100, event.regs / event.capacity * 100)}%"></span></div></div><div class="count">${event.regs}<small>registered</small></div></div>`;
    }).join("") || '<div class="empty">No events yet. Create your first event.</div>';
  };
  renderAttendees = function () {
    const query = (document.getElementById("attSearch")?.value || "").toLowerCase();
    const list = attendees.map((attendee, index) => ({ attendee, index })).filter(row => (row.attendee[0] + row.attendee[1]).toLowerCase().includes(query));
    document.getElementById("attTable").innerHTML = list.map(({ attendee, index }) => {
      const event = events.find(item => item.name === attendee[2]);
      const ended = event && currentEventStatus(event) === "Completed";
      const action = attendee[4] === "Checked in" ? '<span style="color:#8f948b">✓ Done</span>' : ended ? '<span class="tag">Event ended</span>' : `<button class="btn small" onclick="checkin(${index})">Check in</button>`;
      return `<tr><td><strong>${attendee[0]}</strong><br><span style="color:#92968e;font-size:9px">${attendee[1]}</span></td><td>${attendee[2]}</td><td>${attendee[3]}</td><td>Dec 5, 2026</td><td><span class="tag ${attendee[4] === "Checked in" ? "green" : "orange"}">${attendee[4]}</span></td><td>${action}</td></tr>`;
    }).join("") || '<tr><td colspan="6" class="empty">No attendees found.</td></tr>';
  };
  checkin = function (index) {
    const attendee = attendees[index];
    const event = attendee && events.find(item => item.name === attendee[2]);
    if (event && currentEventStatus(event) === "Completed") { toast("This event has ended; check-in is closed."); renderAttendees(); return; }
    if (!attendee) return;
    attendee[4] = "Checked in"; persist(); renderAttendees(); toast(attendee[0] + " checked in successfully");
  };
  document.querySelector(".date-pill")?.remove();
  renderEvents(); renderUpcoming(); renderAttendees();
})();
