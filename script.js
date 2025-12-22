import { 
    spreadProbabilities, 
    surfaceToDangerLevel, 
    calculateFWI, 
    getDangerLevel, 
    getRecommendation, 
    applyWindEffect, 
    classifyNDVIColor,
    calculateSpreadProbability,
    getDangerLevelBySurface
} from './modules/calculations.js';

// Объект для хранения горящих клеток и времени их горения
const burningCells = new Map(); // index -> {startTime, surfaceType, cell, burnDuration}
const burnedCells = new Set(); // Индексы выгоревших клеток

// Время горения для разных типов поверхности (в миллисекундах)
const burnDurations = {
    'forest': 10000,    // 10 секунд
    'soil': 6000,       // 6 секунд
    'farmland': 4000,   // 4 секунды
    'water': 0,
    'sand': 0,
    'unknown': 0
};

// Флаг для цикла обновления
let fireUpdateInterval = null;

// Функция для запуска цикла обновления пожаров
function startFireUpdateLoop() {
    if (fireUpdateInterval) return;
    
    fireUpdateInterval = setInterval(() => {
        updateAllFires();
    }, 1000); // Обновляем каждую секунду
}

// Функция для остановки цикла обновления
function stopFireUpdateLoop() {
    if (fireUpdateInterval) {
        clearInterval(fireUpdateInterval);
        fireUpdateInterval = null;
    }
}

// Обновление всех горящих клеток
function updateAllFires() {
    const now = Date.now();
    const toExtinguish = [];
    
    burningCells.forEach((fireData, index) => {
        const elapsed = now - fireData.startTime;
        
        // Если время горения истекло
        if (elapsed >= fireData.burnDuration) {
            toExtinguish.push(index);
        }
        
        // Эффект мерцания для горящих клеток
        if (fireData.cell.classList.contains('fire')) {
            const progress = elapsed / fireData.burnDuration;
            const opacity = 0.6 + 0.4 * Math.sin(now / 500) * (1 - progress * 0.5);
            fireData.cell.style.opacity = opacity;
        }
    });
    
    // Потушить клетки, у которых истекло время
    toExtinguish.forEach(index => {
        extinguishCell(index, true);
    });
    
    // Если больше нет горящих клеток, останавливаем цикл
    if (burningCells.size === 0) {
        stopFireUpdateLoop();
    }
}

// Потушить клетку
function extinguishCell(index, makeBurned = true) {
    const fireData = burningCells.get(index);
    if (!fireData) return;
    
    // Убираем класс огня
    fireData.cell.classList.remove('fire');
    fireData.cell.style.opacity = '';
    
    // Если нужно сделать выгоревшей
    if (makeBurned) {
        fireData.cell.classList.add('burned');
        fireData.cell.style.backgroundColor = 'rgba(60, 40, 30, 0.8)';
        burnedCells.add(index);
        
        // После пожара лес становится почвой
        if (fireData.surfaceType === 'forest') {
            fireData.cell.dataset.surfaceType = 'soil';
            fireData.cell.classList.remove('forest');
            fireData.cell.classList.add('soil');
            updateCellDangerLevel(fireData.cell, 'medium');
        }
    }
    
    burningCells.delete(index);
}

// Инициализация при загрузке страницы
document.addEventListener('DOMContentLoaded', function() {
    // Установка даты обновления
    document.getElementById('update-date').textContent = new Date().toLocaleString();
    
    // Инициализация карты со средним размером по умолчанию
    initMap(80, 80);
    setTimeout(() => {
        loadStarterMap();
    }, 1000);
    
    // Инициализация мини-карты
    initMiniMap();
    
    // Назначение обработчиков событий
    document.getElementById('calculate-btn').addEventListener('click', calculateFWIHandler);
    document.getElementById('reset-btn').addEventListener('click', resetMap);
    document.getElementById('simulate-btn').addEventListener('click', startSimulation);
    document.getElementById('analyze-ndvi-btn').addEventListener('click', analyzeNDVI);
    document.getElementById('ndvi-upload').addEventListener('change', handleNDVIUpload);
    document.getElementById('test-ndvi-btn').addEventListener('click', createTestNDVI);
    
    // Обработчики для управления размером сетки
    document.getElementById('grid-size').addEventListener('change', handleGridSizeChange);
    document.getElementById('apply-custom-size').addEventListener('click', applyCustomGridSize);
    
    // Инициализация ручного редактирования
    setTimeout(enableManualSurfaceEditing, 1000);
});

// Текущий размер сетки
let currentGridSize = { rows: 80, cols: 80 };

// Инициализация основной карты
function initMap(rows = 80, cols = 80) {
    const mapGrid = document.getElementById('map-grid');
    mapGrid.innerHTML = '';
    
    // Очищаем данные о пожарах
    burningCells.clear();
    burnedCells.clear();
    stopFireUpdateLoop();
    
    // Сохраняем текущий размер
    currentGridSize = { rows, cols };
    
    // Устанавливаем размеры сетки
    mapGrid.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    mapGrid.style.gridTemplateRows = `repeat(${rows}, 1fr)`;
    
    // Создаем клетки
    for (let i = 0; i < rows * cols; i++) {
        const cell = document.createElement('div');
        cell.className = 'map-cell unknown';
        cell.dataset.index = i;
        cell.dataset.surfaceType = 'unknown';
        
        // Добавляем обработчики событий
        cell.addEventListener('click', function(e) {
            handleMapCellClick(this, e);
        });
        
        cell.addEventListener('mouseenter', function() {
            updateMapOverlay(this);
        });
        
        mapGrid.appendChild(cell);
    }
    
    // Обновляем информацию о сетке в оверлее
    updateGridInfo();
}

// Обновление информации о размере сетки в оверлее
function updateGridInfo() {
    const gridInfo = document.querySelector('.grid-info');
    if (gridInfo) {
        gridInfo.textContent = `Сетка: ${currentGridSize.cols}×${currentGridSize.rows}`;
    }
}

// Обработчик изменения размера сетки
function handleGridSizeChange() {
    const select = document.getElementById('grid-size');
    const customControl = document.getElementById('custom-size-control');
    const selectedValue = select.value;
    
    // Показываем/скрываем панель пользовательского размера
    if (selectedValue === 'custom') {
        customControl.style.display = 'flex';
    } else {
        customControl.style.display = 'none';
        
        // Применяем предустановленный размер
        let rows, cols;
        switch (selectedValue) {
            case 'small':
                rows = cols = 120;
                break;
            case 'medium':
                rows = cols = 80;
                break;
            case 'large':
                rows = cols = 40;
                break;
            default:
                rows = cols = 80;
        }
        
        initMap(rows, cols);
    }
}

// Применение пользовательского размера сетки
function applyCustomGridSize() {
    const cols = parseInt(document.getElementById('custom-cols').value) || 80;
    const rows = parseInt(document.getElementById('custom-rows').value) || 80;
    
    // Ограничиваем размеры для производительности
    const maxSize = 200;
    const minSize = 10;
    
    if (cols > maxSize || rows > maxSize) {
        alert(`Максимальный размер сетки: ${maxSize}×${maxSize}`);
        return;
    }
    
    if (cols < minSize || rows < minSize) {
        alert(`Минимальный размер сетки: ${minSize}×${minSize}`);
        return;
    }
    
    initMap(rows, cols);
}

// Обработчик клика по клетке карты
function handleMapCellClick(cell, event) {
    if (event.shiftKey && window.currentSurfaceType) {
        // Shift+клик - изменение типа поверхности
        updateCellSurface(cell, window.currentSurfaceType);
    } else {
        // Обычный клик - переключение пожара
        toggleFireOnCell(cell);
    }
}

// Обновление информации в оверлее
function updateMapOverlay(cell) {
    const overlay = document.querySelector('.map-overlay');
    const index = parseInt(cell.dataset.index);
    const cols = currentGridSize.cols;
    const x = index % cols;
    const y = Math.floor(index / cols);
    const surfaceType = cell.dataset.surfaceType;
    
    const surfaceNames = {
        'water': 'Вода',
        'forest': 'Лес',
        'sand': 'Песок',
        'soil': 'Почва',
        'farmland': 'Сельхозземли',
        'unknown': 'Неизвестно'
    };
    
    // Проверяем статус пожара
    const isBurning = burningCells.has(index);
    const isBurned = burnedCells.has(index);
    
    let fireStatus = '';
    if (isBurning) {
        const fireData = burningCells.get(index);
        const elapsed = Date.now() - fireData.startTime;
        const remaining = Math.max(0, fireData.burnDuration - elapsed);
        fireStatus = `Горит (осталось: ${Math.ceil(remaining/1000)}с)`;
    } else if (isBurned) {
        fireStatus = 'Выгорело';
    }
    
    overlay.innerHTML = `
        <div>Координаты: X: ${x}, Y: ${y}</div>
        <div>Поверхность: ${surfaceNames[surfaceType]}</div>
        <div>Опасность: ${getDangerLevelText(cell)}</div>
        ${fireStatus ? `<div class="fire-status">${fireStatus}</div>` : ''}
        <div class="grid-info">Сетка: ${currentGridSize.cols}×${currentGridSize.rows}</div>
    `;
}

// Получение текстового описания уровня опасности
function getDangerLevelText(cell) {
    if (cell.classList.contains('low')) return 'Низкая';
    if (cell.classList.contains('medium')) return 'Средняя';
    if (cell.classList.contains('high')) return 'Высокая';
    if (cell.classList.contains('extreme')) return 'Чрезвычайная';
    return 'Не определена';
}

// Инициализация мини-карты
function initMiniMap() {
    const miniMap = document.getElementById('mini-map');
    miniMap.innerHTML = '';
    
    // Создаем 10x10 клеток для мини-карты
    for (let i = 0; i < 100; i++) {
        const cell = document.createElement('div');
        cell.className = 'mini-cell';
        miniMap.appendChild(cell);
    }
}

// Обработка загрузки NDVI карты
function handleNDVIUpload(event) {
    const file = event.target.files[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = function(e) {
        console.log('NDVI карта загружена, готово к анализу');
    };
    reader.readAsDataURL(file);
}

// Анализ NDVI карты
function analyzeNDVI() {
    const fileInput = document.getElementById('ndvi-upload');
    const file = fileInput.files[0];
    
    if (!file) {
        alert('Пожалуйста, загрузите NDVI карту');
        return;
    }
    
    const reader = new FileReader();
    reader.onload = function(e) {
        const img = new Image();
        img.onload = function() {
            processNDVIImage(img);
        };
        img.onerror = function() {
            alert('Ошибка загрузки изображения');
        };
        img.src = e.target.result;
    };
    reader.readAsDataURL(file);
}

// Обработка NDVI изображения
function processNDVIImage(img) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    
    // Устанавливаем размеры canvas под текущий размер сетки
    const cols = currentGridSize.cols;
    const rows = currentGridSize.rows;
    
    canvas.width = cols;
    canvas.height = rows;

    try {
        // Вычисляем соотношения сторон
        const imgRatio = img.width / img.height;
        const canvasRatio = cols / rows;
        
        let drawWidth, drawHeight, offsetX, offsetY;
        
        if (imgRatio > canvasRatio) {
            // Изображение шире - масштабируем по высоте
            drawHeight = rows;
            drawWidth = img.width * (rows / img.height);
            offsetX = (cols - drawWidth) / 2;
            offsetY = 0;
        } else {
            // Изображение выше - масштабируем по ширине
            drawWidth = cols;
            drawHeight = img.height * (cols / img.width);
            offsetX = 0;
            offsetY = (rows - drawHeight) / 2;
        }
        
        // Очищаем canvas
        ctx.fillStyle = 'rgb(150, 150, 150)'; // Серый для неизвестных областей
        ctx.fillRect(0, 0, cols, rows);
        
        // Рисуем изображение с масштабированием (вписываем полностью)
        ctx.drawImage(img, offsetX, offsetY, drawWidth, drawHeight);
        
        // Анализируем пиксели
        const imageData = ctx.getImageData(0, 0, cols, rows);
        const data = imageData.data;
        
        const mapCells = document.querySelectorAll('.map-cell');
        
        let classifiedCount = 0;
        const typeCount = { water: 0, forest: 0, sand: 0, soil: 0, farmland: 0, unknown: 0 };
        
        // Обрабатываем каждый пиксель
        for (let y = 0; y < rows; y++) {
            for (let x = 0; x < cols; x++) {
                const pixelIndex = (y * cols + x);
                const dataIndex = pixelIndex * 4;
                
                const r = data[dataIndex];
                const g = data[dataIndex + 1];
                const b = data[dataIndex + 2];
                
                // Используем функцию классификации из модуля расчетов
                const surfaceType = classifyNDVIColor(r, g, b);
                
                // Обновляем соответствующую клетку
                if (mapCells[pixelIndex]) {
                    updateCellSurface(mapCells[pixelIndex], surfaceType);
                    typeCount[surfaceType]++;
                    classifiedCount++;
                }
            }
        }
        
        // Показываем статистику
        const stats = Object.entries(typeCount)
            .filter(([type, count]) => count > 0)
            .map(([type, count]) => `${type}: ${count}`)
            .join(', ');
        
        alert(`NDVI анализ завершен!\nКлассифицировано: ${classifiedCount} клеток\nРаспределение: ${stats}`);
        
    } catch (error) {
        console.error('Ошибка обработки изображения:', error);
        alert('Ошибка обработки изображения. Попробуйте другое изображение.');
    }
}

// Обновление типа поверхности клетки
function updateCellSurface(cell, surfaceType) {
    // Удаляем старые классы поверхностей
    cell.classList.remove('water', 'forest', 'sand', 'soil', 'farmland', 'unknown');
    
    // Добавляем новый класс
    cell.classList.add(surfaceType);
    cell.dataset.surfaceType = surfaceType;
    
    // Обновляем уровень опасности на основе типа поверхности
    updateCellDangerLevel(cell, getDangerLevelBySurface(surfaceType));
}

// Обновление уровня опасности клетки
function updateCellDangerLevel(cell, dangerLevel) {
    // Удаляем старые классы опасности
    cell.classList.remove('low', 'medium', 'high', 'extreme');
    
    // Добавляем новый класс опасности
    cell.classList.add(dangerLevel);
}

// Переключение пожара на клетке
function toggleFireOnCell(cell) {
    const surfaceType = cell.dataset.surfaceType;
    const index = parseInt(cell.dataset.index);
    
    // Проверяем, можно ли поджечь эту поверхность
    if (surfaceType === 'water' || surfaceType === 'sand' || surfaceType === 'unknown') {
        alert('Эту поверхность нельзя поджечь (барьер)');
        return;
    }
    
    // Проверяем, не выгорела ли уже эта клетка
    if (burnedCells.has(index)) {
        alert('Эта территория уже выгорела и не может гореть снова');
        return;
    }
    
    if (!cell.classList.contains('fire')) {
        cell.classList.add('fire');
        
        // Сохраняем информацию о горящей клетке
        burningCells.set(index, {
            startTime: Date.now(),
            surfaceType: surfaceType,
            cell: cell,
            burnDuration: burnDurations[surfaceType] || 5000
        });
        
        // Запускаем цикл обновления, если еще не запущен
        startFireUpdateLoop();
    } else {
        // Потушить при клике на горящую клетку
        extinguishCell(index, false);
    }
}

// Обработчик расчета FWI
function calculateFWIHandler() {
    const temperature = parseFloat(document.getElementById('temperature').value) || 0;
    const humidity = parseFloat(document.getElementById('humidity').value) || 0;
    const windSpeed = parseFloat(document.getElementById('wind-speed').value) || 0;
    const precipitation = parseFloat(document.getElementById('precipitation').value) || 0;
    
    // Используем функцию из модуля расчетов
    const fwi = calculateFWI(temperature, humidity, windSpeed, precipitation);
    
    // Обновляем виджет результатов
    const resultsWidget = document.getElementById('results-widget');
    resultsWidget.innerHTML = `
        <div class="results-active">
            <h3>Расчёт выполнен</h3>
            <p>Индекс FWI: <strong>${fwi.toFixed(2)}</strong></p>
            <p>Уровень опасности: <strong>${getDangerLevel(fwi)}</strong></p>
            <p>Рекомендация: <strong>${getRecommendation(fwi)}</strong></p>
        </div>
        <div class="mini-map" id="mini-map"></div>
    `;
    
    // Переинициализируем мини-карту
    initMiniMap();
    
    // Запускаем симуляцию на мини-карте
    simulateFireSpread();
}

// Симуляция распространения пожара на мини-карте
function simulateFireSpread() {
    const miniCells = document.querySelectorAll('#mini-map .mini-cell');
    
    // Очищаем мини-карту
    miniCells.forEach(cell => {
        cell.classList.remove('fire');
    });
    
    // Устанавливаем начальный очаг пожара в центре
    const centerIndex = 45; // Примерно центр для 10x10 сетки
    miniCells[centerIndex].classList.add('fire');
    
    // Распространяем пожар с задержками для анимации
    setTimeout(() => spreadFire(miniCells, centerIndex - 1), 300);
    setTimeout(() => spreadFire(miniCells, centerIndex + 1), 500);
    setTimeout(() => spreadFire(miniCells, centerIndex - 10), 700);
    setTimeout(() => spreadFire(miniCells, centerIndex + 10), 900);
    setTimeout(() => spreadFire(miniCells, centerIndex - 11), 1100);
    setTimeout(() => spreadFire(miniCells, centerIndex - 9), 1300);
    setTimeout(() => spreadFire(miniCells, centerIndex + 9), 1500);
    setTimeout(() => spreadFire(miniCells, centerIndex + 11), 1700);
}

// Распространение пожара на соседние клетки мини-карты
function spreadFire(cells, index) {
    if (index >= 0 && index < cells.length) {
        cells[index].classList.add('fire');
    }
}

// Сброс карты
function resetMap() {
    initMap(currentGridSize.rows, currentGridSize.cols);
    
    // Сбрасываем результаты
    const resultsWidget = document.getElementById('results-widget');
    resultsWidget.innerHTML = `
        <div class="results-placeholder">
            <p>Расчёт не выполнен</p>
            <p>Введите данные и нажмите "Рассчитать"</p>
        </div>
        <div class="mini-map" id="mini-map"></div>
    `;
    
    initMiniMap();
    
    // Сбрасываем загрузку файла
    document.getElementById('ndvi-upload').value = '';
}

// Запуск симуляции на основной карте
function startSimulation() {
    const mapCells = document.querySelectorAll('.map-cell');
    const fireCells = [];
    
    // Находим все клетки с пожаром
    mapCells.forEach((cell, index) => {
        if (cell.classList.contains('fire')) {
            fireCells.push(index);
        }
    });
    
    if (fireCells.length === 0) {
        alert('Нет активных пожаров для симуляции. Нажмите на карту, чтобы создать очаги пожара.');
        return;
    }
    
    // Распространяем пожар от каждой горящей клетки
    fireCells.forEach(index => {
        spreadToNeighbors(mapCells, index);
    });
    
    alert('Симуляция запущена! Пожар будет распространяться с учетом типов поверхности и ветра.');
}

// Функция распространения пожара на соседние клетки
function spreadToNeighbors(cells, index) {
    const cols = currentGridSize.cols;
    const rows = currentGridSize.rows;
    
    const windDirection = parseInt(document.getElementById('wind-direction').value) || 0;
    const windEffect = parseFloat(document.getElementById('wind-effect').value) || 1.0;
    
    // Проверяем, горит ли еще эта клетка
    if (!burningCells.has(index)) return;
    
    const fireData = burningCells.get(index);
    if (!fireData) return;
    
    // Определяем индексы соседей (8-связность)
    const neighbors = [
        {index: index - cols, dx: 0, dy: -1},    // сверху
        {index: index + cols, dx: 0, dy: 1},     // снизу
        {index: index - 1, dx: -1, dy: 0},       // слева
        {index: index + 1, dx: 1, dy: 0},        // справа
        {index: index - cols - 1, dx: -1, dy: -1}, // сверху-слева
        {index: index - cols + 1, dx: 1, dy: -1},  // сверху-справа
        {index: index + cols - 1, dx: -1, dy: 1},  // снизу-слева
        {index: index + cols + 1, dx: 1, dy: 1}    // снизу-справа
    ];
    
    neighbors.forEach(neighbor => {
        // Проверяем, что сосед существует и не выходит за границы
        if (neighbor.index >= 0 && neighbor.index < cells.length && 
            Math.abs((neighbor.index % cols) - (index % cols)) <= 1) {
            
            const neighborCell = cells[neighbor.index];
            const surfaceType = neighborCell.dataset.surfaceType;
            
            // Пропускаем барьеры и выгоревшие клетки
            if (surfaceType === 'water' || surfaceType === 'sand' || surfaceType === 'unknown' || 
                burnedCells.has(neighbor.index)) {
                return;
            }
            
            // Используем функцию из модуля расчетов для базовой вероятности
            const baseProbability = calculateSpreadProbability(
                surfaceType, 
                neighbor.dx, 
                neighbor.dy, 
                windDirection, 
                windEffect
            );
            
            // Если вероятность 0, не распространяем
            if (baseProbability === 0) return;
            
            // Уменьшаем вероятность со временем горения
            const elapsed = Date.now() - fireData.startTime;
            const progress = elapsed / fireData.burnDuration;
            const timeFactor = 1 - progress * 0.7; // Чем дольше горит, тем меньше вероятность распространения
            
            const finalProbability = baseProbability * timeFactor;
            
            // Поджигаем соседа с учетом вероятности
            if (!neighborCell.classList.contains('fire') && Math.random() < finalProbability) {
                setTimeout(() => {
                    neighborCell.classList.add('fire');
                    
                    // Добавляем в горящие клетки
                    burningCells.set(neighbor.index, {
                        startTime: Date.now(),
                        surfaceType: surfaceType,
                        cell: neighborCell,
                        burnDuration: burnDurations[surfaceType] || 5000
                    });
                    
                    // Запускаем цикл обновления
                    startFireUpdateLoop();
                    
                    // Рекурсивно распространяем пожар
                    setTimeout(() => {
                        spreadToNeighbors(cells, neighbor.index);
                    }, 300 + Math.random() * 500);
                }, Math.random() * 400);
            }
        }
    });
}

// Включение ручного редактирования типов поверхности
function enableManualSurfaceEditing() {
    const mapCells = document.querySelectorAll('.map-cell');
    
    // Создаем панель выбора типа поверхности
    const surfacePanel = document.createElement('div');
    surfacePanel.className = 'surface-panel';
    surfacePanel.innerHTML = `
        <h3>Ручная корректировка (Shift+клик)</h3>
        <div class="surface-options">
            <button data-type="water">Вода</button>
            <button data-type="forest">Лес</button>
            <button data-type="sand">Песок</button>
            <button data-type="soil">Почва</button>
            <button data-type="farmland">Сельхоз</button>
            <button data-type="unknown">Неизвестно</button>
        </div>
        <div style="margin-top: 0.5rem; font-size: 0.8rem; color: var(--text-muted);">
            Зажмите Shift и кликните по карте для изменения типа поверхности
        </div>
    `;
    
    document.querySelector('.control-panel').appendChild(surfacePanel);
    
    // Устанавливаем тип поверхности по умолчанию
    window.currentSurfaceType = 'forest';
    
    // Обработчики для кнопок выбора поверхности
    surfacePanel.querySelectorAll('button').forEach(button => {
        button.addEventListener('click', function() {
            window.currentSurfaceType = this.dataset.type;
            
            // Визуальная обратная связь
            surfacePanel.querySelectorAll('button').forEach(btn => {
                btn.style.backgroundColor = '';
                btn.style.borderColor = '';
            });
            this.style.backgroundColor = 'rgba(45, 140, 255, 0.2)';
            this.style.borderColor = 'var(--accent-blue)';
        });
    });
    
    // Выбираем первую кнопку по умолчанию
    surfacePanel.querySelector('button[data-type="forest"]').click();
}

// Функция для создания тестовой NDVI карты
function createTestNDVI() {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const cols = currentGridSize.cols;
    const rows = currentGridSize.rows;
    
    canvas.width = cols;
    canvas.height = rows;

    // Очищаем canvas серым цветом для неизвестных областей
    ctx.fillStyle = 'rgb(150, 150, 150)';
    ctx.fillRect(0, 0, cols, rows);

    // Создаем шум Перлина для естественных форм
    function noise(x, y) {
        return Math.sin(x * 0.05) * Math.cos(y * 0.05) + 
               Math.sin(x * 0.025 + y * 0.015) * 0.5 +
               Math.sin(x * 0.01) * Math.cos(y * 0.02) * 0.3;
    }

    // Функция для проверки принадлежности к эллипсу
    function inEllipse(x, y, centerX, centerY, radiusX, radiusY, angle) {
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const dx = x - centerX;
        const dy = y - centerY;
        const rotatedX = dx * cos + dy * sin;
        const rotatedY = -dx * sin + dy * cos;
        return (rotatedX * rotatedX) / (radiusX * radiusX) + 
               (rotatedY * rotatedY) / (radiusY * radiusY) <= 1;
    }

    // Создаем различные зоны с естественными формами
    const zones = [
        { type: 'water', centerX: cols * 0.2, centerY: rows * 0.2, radiusX: cols * 0.12, radiusY: rows * 0.1, angle: 0.3 },
        { type: 'water', centerX: cols * 0.8, centerY: rows * 0.1, radiusX: cols * 0.08, radiusY: rows * 0.07, angle: -0.2 },
        { type: 'sand', centerX: cols * 0.9, centerY: rows * 0.25, radiusX: cols * 0.2, radiusY: rows * 0.12, angle: 0.5 },
        { type: 'forest', centerX: cols * 0.5, centerY: rows * 0.5, radiusX: cols * 0.3, radiusY: rows * 0.25, angle: 0.1 },
        { type: 'forest', centerX: cols * 0.25, centerY: rows * 0.7, radiusX: cols * 0.17, radiusY: rows * 0.2, angle: -0.4 },
        { type: 'soil', centerX: cols * 0.75, centerY: rows * 0.75, radiusX: cols * 0.25, radiusY: rows * 0.17, angle: 0.2 },
        { type: 'farmland', centerX: cols * 0.4, centerY: rows * 0.9, radiusX: cols * 0.12, radiusY: rows * 0.1, angle: 0.6 }
    ];

    // Создаем реки (линейные зоны)
    function inRiver(x, y) {
        // Река 1 - диагональная
        const river1 = Math.abs((x - y * 0.7) - cols * 0.3) < 3 + noise(x, y) * 2;
        // Река 2 - горизонтальная с изгибом
        const river2 = Math.abs(y - rows * 0.4 - Math.sin(x * 0.05) * rows * 0.08) < 2 + noise(x, y);
        return river1 || river2;
    }

    // Создаем дороги (песчаные полосы)
    function inRoad(x, y) {
        const road1 = Math.abs(x - cols * 0.7) < 2 + noise(x, y) * 1;
        const road2 = Math.abs(y - rows * 0.6 - Math.cos(x * 0.04) * rows * 0.05) < 1.5 + noise(x, y) * 1;
        return road1 || road2;
    }

    for (let x = 0; x < cols; x++) {
        for (let y = 0; y < rows; y++) {
            let surfaceType = 'unknown';
            let foundInZone = false;

            // Проверяем реки (преимущество)
            if (inRiver(x, y)) {
                surfaceType = 'water';
                foundInZone = true;
            }
            // Проверяем дороги
            else if (inRoad(x, y)) {
                surfaceType = 'sand';
                foundInZone = true;
            }
            // Проверяем основные зоны
            else {
                for (const zone of zones) {
                    if (inEllipse(x, y, zone.centerX, zone.centerY, 
                                 zone.radiusX + noise(x, y) * 5, 
                                 zone.radiusY + noise(x, y) * 5, 
                                 zone.angle)) {
                        surfaceType = zone.type;
                        foundInZone = true;
                        break;
                    }
                }
            }

            // Если не в зоне, создаем естественный ландшафт на основе шума
            if (!foundInZone) {
                const n = noise(x, y);
                if (n > 0.3) {
                    surfaceType = 'forest';
                } else if (n > -0.2) {
                    surfaceType = 'soil';
                } else if (n > -0.5) {
                    surfaceType = 'farmland';
                } else {
                    surfaceType = 'sand';
                }
            }

            // Устанавливаем цвет в зависимости от типа поверхности
            let r, g, b;
            switch (surfaceType) {
                case 'water':
                    r = 0 + Math.random() * 30;
                    g = 100 + Math.random() * 40;
                    b = 200 + Math.random() * 55;
                    break;
                case 'forest':
                    r = 30 + Math.random() * 40;
                    g = 120 + Math.random() * 60;
                    b = 40 + Math.random() * 30;
                    break;
                case 'sand':
                    r = 220 + Math.random() * 35;
                    g = 200 + Math.random() * 55;
                    b = 80 + Math.random() * 40;
                    break;
                case 'soil':
                    r = 160 + Math.random() * 50;
                    g = 100 + Math.random() * 40;
                    b = 60 + Math.random() * 30;
                    break;
                case 'farmland':
                    r = 80 + Math.random() * 40;
                    g = 150 + Math.random() * 50;
                    b = 120 + Math.random() * 40;
                    break;
                default:
                    r = 150; g = 150; b = 150;
            }

            ctx.fillStyle = `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
            ctx.fillRect(x, y, 1, 1);
        }
    }

    // Конвертируем в Data URL и загружаем
    const dataURL = canvas.toDataURL();
    const img = new Image();
    img.onload = function() {
        processNDVIImage(img);
        alert(`Тестовая NDVI карта создана (${cols}×${rows})! Теперь можно запустить симуляцию.\n\nОсобенности карты:\n• Естественные формы зон\n• Диагональные реки\n• Извилистые дороги\n• Лес распространяет пожар БЫСТРЕЕ (90%)\n• Почва медленно (30%)\n• Сельхоз очень медленно (20%)`);
    };
    img.src = dataURL;
}

// Загрузка стартовой карты при инициализации
function loadStarterMap() {
    const img = new Image();
    img.onload = function() {
        console.log('Стартовая карта загружена, применяем к сетке...');
        processNDVIImage(img);
        
        // Добавляем несколько начальных очагов пожара для демонстрации
        setTimeout(() => {
            const mapCells = document.querySelectorAll('.map-cell');
            const cols = currentGridSize.cols;
            
            // Добавляем очаги пожара в случайных лесных зонах
            let firesAdded = 0;
            for (let i = 0; i < mapCells.length && firesAdded < 3; i++) {
                if (mapCells[i].dataset.surfaceType === 'forest' && Math.random() < 0.01) {
                    mapCells[i].classList.add('fire');
                    
                    // Добавляем в горящие клетки
                    burningCells.set(i, {
                        startTime: Date.now(),
                        surfaceType: 'forest',
                        cell: mapCells[i],
                        burnDuration: burnDurations['forest']
                    });
                    
                    firesAdded++;
                }
            }
            
            if (firesAdded > 0) {
                console.log(`Добавлено ${firesAdded} начальных очагов пожара`);
                startFireUpdateLoop();
            }
        }, 500);
    };
    img.onerror = function() {
        console.log('Стартовая карта не найдена, создаем тестовую карту...');
        createTestNDVI();
    };
    
    // Загружаем карту из папки images
    img.src = './images/ndvi.png';
}