// Calcula la fecha de predicción y los tres días que debemos pedir a Kunna.
function getTimeRange(now = new Date()) {
    const year = now.getFullYear();
    const month = now.getMonth();
    const day = now.getDate();

    // A partir de las 23:00 hora local, predecimos el día siguiente.
    const nextDay = now.getHours() >= 23 ? 1 : 0;
    const predictionDate = new Date(Date.UTC(year, month, day + nextDay));

    // El final es exclusivo: para predecir el día 4, pedimos los días 1, 2 y 3.
    const end = new Date(predictionDate);
    const start = new Date(end);
    start.setUTCDate(start.getUTCDate() - 3);

    return { start, end, predictionDate };
}

// TODO 2: extraer, ordenar y validar las tres medidas diarias.
function processMeasurements(data, predictionDate) {
    const records = data?.data?.records;

    if (!Array.isArray(records) || records.length !== 3) {
        throw new Error("Se esperaban tres medidas diarias de Kunna");
    }

    const measurements = records.map(record => {
        if (typeof record?.timestamp !== "string" ||
            !Number.isFinite(Date.parse(record.timestamp))) {
            throw new Error("Kunna ha devuelto una medida con una fecha inválida");
        }

        if (!Number.isFinite(record.value)) {
            throw new Error("Kunna ha devuelto un consumo inválido");
        }

        return {
            timestamp: record.timestamp,
            consumption: record.value
        };
    });

    // Del día más reciente al más antiguo.
    measurements.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));

    for (let i = 0; i < measurements.length; i++) {
        const expectedDate = new Date(predictionDate);
        expectedDate.setUTCDate(expectedDate.getUTCDate() - (i + 1));

        const expectedDay = expectedDate.toISOString().slice(0, 10);
        const actualDay = measurements[i].timestamp.slice(0, 10);

        if (actualDay !== expectedDay) {
            throw new Error(`Se esperaba el día ${expectedDay} y llegó ${actualDay}`);
        }
    }

    return measurements;
}

// TODO 3: construir el vector en el orden que espera el modelo del sprint 2.
function buildFeatures(measurements, predictionDate) {
    const diaSemana = (predictionDate.getUTCDay() + 6) % 7;
    const mes = predictionDate.getUTCMonth() + 1;

    return [
        measurements[0].consumption,
        measurements[1].consumption,
        measurements[2].consumption,
        predictionDate.getUTCHours(),
        diaSemana,
        mes,
        predictionDate.getUTCDate()
    ];
}

// Función que llama el controlador.
async function acquireSample() {
    // TODO 1: pedir a Kunna el consumo agregado de los tres días anteriores.
    const timeRange = getTimeRange();

    const body = {
        time_range: {
            start: timeRange.start.toISOString(),
            end: timeRange.end.toISOString()
        },
        aggregation: {
            operations: "sum",
            interval_minutes: 1440,
            group_by: "device_id"
        },
        filters: [
            { field: "device_id", values: [process.env.KUNNA_ALIAS] },
            { field: "magnitude", values: ["electricityfacility"] }
        ],
        export_format: "json"
    };

    const response = await fetch(process.env.KUNNA_URL, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "x-token-open-api": process.env.TOKEN
        },
        body: JSON.stringify(body)
    });

    if (!response.ok) {
        throw new Error(`Kunna ha respondido con HTTP ${response.status}`);
    }

    const data = await response.json();

    // TODO 2: preparar las medidas.
    const measurements = processMeasurements(data, timeRange.predictionDate);

    // TODO 3: construir las siete características.
    const features = buildFeatures(measurements, timeRange.predictionDate);

    // TODO 4: devolver el resultado al controlador.
        return {
        source: "KUNNA",
        deviceId: process.env.KUNNA_ALIAS,
        magnitude: "electricityfacility",
        metric: "kWh",
        timeStart: timeRange.start,
        timeEnd: timeRange.end,
        predictionDate: timeRange.predictionDate,
        measurements: measurements,
        features: features,
        featureCount: features.length
    };
}

module.exports = {
    acquireSample
};

