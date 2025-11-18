
// Матрица вероятностей распространения
const spreadProbabilities = {
    'water': 0,      // Полный барьер
    'sand': 0,       // Полный барьер  
    'forest': 0.9,   // Высокая скорость
    'soil': 0.3,     // Средняя скорость
    'farmland': 0.2, // Низкая скорость
    'unknown': 0     // По умолчанию
};

// Карта соответствия типов поверхности уровням опасности
const surfaceToDangerLevel = {
    'water': 'low',
    'sand': 'low', 
    'forest': 'high',
    'soil': 'medium',
    'farmland': 'medium',
    'unknown': 'medium'
};

// Расчет индекса пожарной опасности (FWI)
function calculateFWI(temperature, humidity, windSpeed, precipitation) {
    // Упрощенный расчет FWI
    let fwi = (temperature * 0.5) + ((100 - humidity) * 0.3) + (windSpeed * 0.15) - (precipitation * 2);
    fwi = Math.max(0, fwi); // FWI не может быть отрицательным
    return fwi;
}

// Определение уровня опасности по FWI
function getDangerLevel(fwi) {
    if (fwi < 5) return 'Низкий';
    if (fwi < 15) return 'Умеренный';
    if (fwi < 30) return 'Высокий';
    if (fwi < 50) return 'Очень высокий';
    return 'Экстремальный';
}

// Получение рекомендации по уровню опасности
function getRecommendation(fwi) {
    if (fwi < 5) return 'Опасность минимальна';
    if (fwi < 15) return 'Соблюдайте осторожность';
    if (fwi < 30) return 'Ограничьте посещение леса';
    if (fwi < 50) return 'Высокий риск возгорания';
    return 'Критическая ситуация, возможны крупные пожары';
}

// Применение эффекта ветра
function applyWindEffect(baseProbability, dx, dy, windDirection, windEffect) {
    // Преобразуем направление ветра в радианы
    const windRad = windDirection * Math.PI / 180;
    
    // Вычисляем направление к соседу
    const directionRad = Math.atan2(dy, dx);
    
    // Вычисляем разницу углов
    let angleDiff = Math.abs(windRad - directionRad);
    angleDiff = Math.min(angleDiff, 2 * Math.PI - angleDiff);
    
    // Коэффициент влияния ветра
    let windFactor = 1.0;
    
    if (angleDiff < Math.PI / 4) {
        // Попутный ветер - усиление
        windFactor = windEffect;
    } else if (angleDiff > 3 * Math.PI / 4) {
        // Встречный ветер - ослабление
        windFactor = 1.0 / windEffect;
    }
    
    return Math.min(0.95, baseProbability * windFactor);
}

// Функция классификации цвета NDVI
function classifyNDVIColor(r, g, b) {
    if (r > 240 && g > 240 && b > 240) {
        return 'unknown';
    }
    // Нормализуем цвета
    const total = r + g + b;
    if (total === 0) return 'unknown';
    
    const rNorm = r / total;
    const gNorm = g / total;
    const bNorm = b / total;
    
    // Синий - вода (барьер) - синий преобладает
    if (b > r + 50 && b > g + 50 && b > 150) return 'water';
    
    // Зеленый - лес (высокая горючесть) - зеленый преобладает
    if (g > r + 30 && g > b + 30 && g > 120) return 'forest';
    
    // Желтый - песок (барьер) - красный и зеленый высокие, синий низкий
    if (r > 180 && g > 160 && b < 100 && Math.abs(r - g) < 60) return 'sand';
    
    // Красный - открытая почва (средняя горючесть) - красный преобладает
    if (r > g + 50 && r > b + 50 && r > 150) return 'soil';
    
    // Бирюзовый - сельхозземли - зеленый и синий высокие
    if (g > 120 && b > 120 && r < g - 30 && r < b - 30) return 'farmland';
    
    return 'unknown';
}

// Расчет вероятности распространения для клетки
function calculateSpreadProbability(surfaceType, dx, dy, windDirection, windEffect) {
    const baseProbability = spreadProbabilities[surfaceType] || 0;
    
    if (baseProbability === 0) return 0;
    
    return applyWindEffect(baseProbability, dx, dy, windDirection, windEffect);
}

// Получение уровня опасности по типу поверхности
function getDangerLevelBySurface(surfaceType) {
    return surfaceToDangerLevel[surfaceType] || 'medium';
}

// Экспортируем все функции
export {
    spreadProbabilities,
    surfaceToDangerLevel,
    calculateFWI,
    getDangerLevel,
    getRecommendation,
    applyWindEffect,
    classifyNDVIColor,
    calculateSpreadProbability,
    getDangerLevelBySurface
};