-- U8: QR arrival. The driver's link carries this token; the gate keeper's phone scans it and confirms with GATE_TOKEN.
ALTER TABLE trucks ADD COLUMN arrival_token TEXT;
CREATE UNIQUE INDEX trucks_arrival_token ON trucks(arrival_token);
