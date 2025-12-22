// динамика пожара, затухания
// Конфигурация горения разных типов поверхности
export const burnConfig = {
    'forest': { duration: 10000, spreadChance: 0.9, extinguishChance: 0.02 },// время. вер возг. вер затух
    'soil': { duration: 6000, spreadChance: 0.3, extinguishChance: 0.1 },
    'farmland': { duration: 4000, spreadChance: 0.2, extinguishChance: 0.2 },
    'water': { duration: 0, spreadChance: 0, extinguishChance: 1.0 },
    'sand': { duration: 0, spreadChance: 0, extinguishChance: 1.0 },
    'unknown': { duration: 3000, spreadChance: 0, extinguishChance: 0.3 }
};

// Класс для управления пожарами
export class FireManager {
    constructor() {
        this.activeFires = new Map(); // index -> {startTime, surfaceType, cell}
        this.burnedCells = new Set(); // Индексы выгоревших клеток
        this.updateInterval = null;
        this.isRunning = false;
    }
    
    // Зажечь клетку
    igniteCell(cell, surfaceType) {
        if (surfaceType === 'water' || surfaceType === 'sand') return false;
        
        const index = parseInt(cell.dataset.index);
        
        // Не зажигаем уже горящие или выгоревшие
        if (this.activeFires.has(index) || this.burnedCells.has(index)) {
            return false;
        }
        
        const config = burnConfig[surfaceType];
        if (!config || config.duration === 0) return false;
        
        this.activeFires.set(index, {
            cell: cell,
            surfaceType: surfaceType,
            startTime: Date.now(),
            duration: config.duration,
            spreadChance: config.spreadChance,
            extinguishChance: config.extinguishChance
        });
        
        cell.classList.add('fire');
        this.startUpdateLoop();
        return true;
    }
    
    // Потушить клетку
    extinguishCell(index, makeBurned = true) {
        const fire = this.activeFires.get(index);
        if (!fire) return;
        
        // Убираем огонь
        fire.cell.classList.remove('fire');
        
        // Если делать выгоревшей
        if (makeBurned) {
            fire.cell.classList.add('burned');
            fire.cell.style.backgroundColor = 'rgba(60, 40, 30, 0.8)';
            this.burnedCells.add(index);
            
            // После пожара лес становится почвой
            if (fire.surfaceType === 'forest') {
                fire.cell.dataset.surfaceType = 'soil';
                fire.cell.classList.remove('forest');
                fire.cell.classList.add('soil');
            }
        }
        
        this.activeFires.delete(index);
    }
    
    // Запустить цикл обновления
    startUpdateLoop() {
        if (this.isRunning) return;
        
        this.isRunning = true;
        this.updateInterval = setInterval(() => {
            this.updateFires();
        }, 1000); // Обновляем каждую секунду
    }
    
    // Остановить цикл обновления
    stopUpdateLoop() {
        if (this.updateInterval) {
            clearInterval(this.updateInterval);
            this.updateInterval = null;
            this.isRunning = false;
        }
    }
    
    // Обновить все пожары
    updateFires() {
        const now = Date.now();
        const toExtinguish = [];
        
        this.activeFires.forEach((fire, index) => {
            const elapsed = now - fire.startTime;
            
            // Проверяем время горения
            if (elapsed >= fire.duration) {
                toExtinguish.push(index);
                return;
            }
            
            // Проверяем вероятность самозатухания
            if (Math.random() < fire.extinguishChance) {
                toExtinguish.push(index);
                return;
            }
            
            // Эффект мерцания
            const progress = elapsed / fire.duration;
            const opacity = 0.6 + 0.4 * Math.sin(now / 500) * (1 - progress * 0.5);
            fire.cell.style.opacity = opacity;
        });
        
        // Потушить отмеченные клетки
        toExtinguish.forEach(index => {
            this.extinguishCell(index, true);
        });
        
        // Если пожаров не осталось, останавливаем цикл
        if (this.activeFires.size === 0) {
            this.stopUpdateLoop();
        }
    }
    
    // Получить вероятность распространения для клетки
    getSpreadProbability(index) {
        const fire = this.activeFires.get(index);
        if (!fire) return 0;
        
        const elapsed = Date.now() - fire.startTime;
        const progress = elapsed / fire.duration;
        
        // Вероятность уменьшается со временем
        return fire.spreadChance * (1 - progress * 0.5);
    }
    
    // Проверить, горит ли клетка
    isBurning(index) {
        return this.activeFires.has(index);
    }
    
    // Проверить, выгорела ли клетка
    isBurned(index) {
        return this.burnedCells.has(index);
    }
    
    // Потушить все пожары
    extinguishAll() {
        this.activeFires.forEach((fire, index) => {
            fire.cell.classList.remove('fire');
            fire.cell.style.opacity = '';
        });
        this.activeFires.clear();
        this.stopUpdateLoop();
    }
    
    // Сбросить все (включая выгоревшие)
    resetAll() {
        this.extinguishAll();
        this.burnedCells.forEach(index => {
            const cell = document.querySelector(`.map-cell[data-index="${index}"]`);
            if (cell) {
                cell.classList.remove('burned');
                cell.style.backgroundColor = '';
            }
        });
        this.burnedCells.clear();
    }
    
    // Получить статистику
    getStats() {
        return {
            activeFires: this.activeFires.size,
            burnedAreas: this.burnedCells.size
        };
    }
}