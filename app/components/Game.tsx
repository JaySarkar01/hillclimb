'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import Matter from 'matter-js';

const Game: React.FC = () => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const engineRef = useRef<Matter.Engine | null>(null);
    const requestRef = useRef<number | null>(null);
    
    // Game State
    const [gameState, setGameState] = useState<'START' | 'PLAYING' | 'GAMEOVER'>('START');
    const [stats, setStats] = useState({ distance: 0, fuel: 100, coins: 0, bestDistance: 0 });
    const [gameOverReason, setGameOverReason] = useState('');
    
    const keysPressed = useRef<{ [key: string]: boolean }>({});
    const gameData = useRef({
        coins: [] as { x: number, y: number, collected: boolean, body: Matter.Body }[],
        fuelPacks: [] as { x: number, y: number, collected: boolean, body: Matter.Body }[],
        particles: [] as { x: number, y: number, vx: number, vy: number, life: number, color: string }[],
        lastFuelX: 0,
        flipTimer: 0
    });

    const initGame = useCallback(() => {
        if (!canvasRef.current) return;

        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const engine = Matter.Engine.create();
        engine.gravity.y = 1.6;
        engineRef.current = engine;

        const world = engine.world;
        const CANVAS_WIDTH = window.innerWidth;
        const CANVAS_HEIGHT = window.innerHeight;
        canvas.width = CANVAS_WIDTH;
        canvas.height = CANVAS_HEIGHT;

        gameData.current = {
            coins: [],
            fuelPacks: [],
            particles: [],
            lastFuelX: 0,
            flipTimer: 0
        };
        keysPressed.current = {}; // Reset input state to prevent auto-running
        setStats(prev => ({ ...prev, distance: 0, fuel: 100, coins: 0 }));

        const carX = 200;
        const carY = CANVAS_HEIGHT - 400;
        const chassisWidth = 90;
        const chassisHeight = 35;
        const wheelRadius = 20;

        const chassis = Matter.Bodies.rectangle(carX, carY, chassisWidth, chassisHeight, {
            collisionFilter: { group: Matter.Body.nextGroup(true) },
            density: 0.0012,
            friction: 0.3,
            label: 'chassis'
        });

        const wheelA = Matter.Bodies.circle(carX - 30, carY + 25, wheelRadius, {
            collisionFilter: { group: Matter.Body.nextGroup(true) },
            friction: 0.9,
            restitution: 0.3,
            label: 'wheel'
        });

        const wheelB = Matter.Bodies.circle(carX + 30, carY + 25, wheelRadius, {
            collisionFilter: { group: Matter.Body.nextGroup(true) },
            friction: 0.9,
            restitution: 0.3,
            label: 'wheel'
        });

        const axelA = Matter.Constraint.create({
            bodyA: chassis,
            pointA: { x: -30, y: 20 },
            bodyB: wheelA,
            stiffness: 0.15,
            length: 5,
        });

        const axelB = Matter.Constraint.create({
            bodyA: chassis,
            pointA: { x: 30, y: 20 },
            bodyB: wheelB,
            stiffness: 0.15,
            length: 5,
        });

        Matter.Composite.add(world, [chassis, wheelA, wheelB, axelA, axelB]);

        const terrainSegments: Matter.Body[] = [];
        const segmentWidth = 45;
        let lastX = -1000;
        let lastY = CANVAS_HEIGHT - 150;

        const generateTerrain = (startX: number, count: number) => {
            let currentX = startX;
            for (let i = 0; i < count; i++) {
                const nextX = currentX + segmentWidth;
                const noise = Math.sin(currentX * 0.008) * 40 + 
                              Math.sin(currentX * 0.02) * 20 + 
                              Math.cos(currentX * 0.005) * 60;
                
                const nextY = CANVAS_HEIGHT - 150 + noise;
                const angle = Math.atan2(nextY - lastY, nextX - currentX);
                const midX = (currentX + nextX) / 2;
                const midY = (lastY + nextY) / 2;
                const length = Math.sqrt(Math.pow(nextX - currentX, 2) + Math.pow(nextY - lastY, 2));

                const segment = Matter.Bodies.rectangle(midX, midY, length + 5, 40, {
                    isStatic: true,
                    angle: angle,
                    friction: 0.9,
                    label: 'terrain'
                });

                Matter.Composite.add(world, segment);
                terrainSegments.push(segment);

                if (i % 8 === 0 && i > 10) {
                    const coin = Matter.Bodies.circle(midX, midY - 60, 10, { isSensor: true, isStatic: true, label: 'coin' });
                    Matter.Composite.add(world, coin);
                    gameData.current.coins.push({ x: midX, y: midY - 60, collected: false, body: coin });
                }

                if (currentX - gameData.current.lastFuelX > 1800) {
                    const fuel = Matter.Bodies.rectangle(midX, midY - 60, 20, 25, { isSensor: true, isStatic: true, label: 'fuel' });
                    Matter.Composite.add(world, fuel);
                    gameData.current.fuelPacks.push({ x: midX, y: midY - 60, collected: false, body: fuel });
                    gameData.current.lastFuelX = currentX;
                }

                lastX = nextX;
                lastY = nextY;
                currentX = nextX;
            }
        };

        generateTerrain(lastX, 80);

        Matter.Events.on(engine, 'collisionStart', (event) => {
            event.pairs.forEach(pair => {
                const { bodyA, bodyB } = pair;
                const labels = [bodyA.label, bodyB.label];

                if (labels.includes('chassis') && labels.includes('coin')) {
                    const coinBody = bodyA.label === 'coin' ? bodyA : bodyB;
                    const coin = gameData.current.coins.find(c => c.body === coinBody);
                    if (coin && !coin.collected) {
                        coin.collected = true;
                        setStats(s => ({ ...s, coins: s.coins + 10 }));
                        Matter.Composite.remove(world, coinBody);
                    }
                }

                if (labels.includes('chassis') && labels.includes('fuel')) {
                    const fuelBody = bodyA.label === 'fuel' ? bodyA : bodyB;
                    const fuel = gameData.current.fuelPacks.find(f => f.body === fuelBody);
                    if (fuel && !fuel.collected) {
                        fuel.collected = true;
                        setStats(s => ({ ...s, fuel: Math.min(100, s.fuel + 40) }));
                        Matter.Composite.remove(world, fuelBody);
                    }
                }
            });
        });

        const handleKeyDown = (e: KeyboardEvent) => (keysPressed.current[e.key] = true);
        const handleKeyUp = (e: KeyboardEvent) => (keysPressed.current[e.key] = false);
        window.addEventListener('keydown', handleKeyDown);
        window.addEventListener('keyup', handleKeyUp);

        let frame = 0;
        const update = () => {
            if (gameState !== 'PLAYING') return;

            frame++;
            Matter.Engine.update(engine, 1000 / 60);

            let isDriving = false;
            const torque = 0.08;
            if (keysPressed.current['ArrowRight'] || keysPressed.current['d'] || keysPressed.current['ArrowUp'] || keysPressed.current['w']) {
                Matter.Body.setAngularVelocity(wheelB, wheelB.angularVelocity + torque);
                Matter.Body.setAngularVelocity(wheelA, wheelA.angularVelocity + torque);
                isDriving = true;
                
                // Exhaust particles
                if (frame % 3 === 0) {
                    gameData.current.particles.push({
                        x: chassis.position.x - 40,
                        y: chassis.position.y,
                        vx: -2 - Math.random() * 2,
                        vy: -Math.random(),
                        life: 1,
                        color: 'rgba(200, 200, 200, 0.5)'
                    });
                }
            }
            if (keysPressed.current['ArrowLeft'] || keysPressed.current['a'] || keysPressed.current['ArrowDown'] || keysPressed.current['s']) {
                Matter.Body.setAngularVelocity(wheelB, wheelB.angularVelocity - torque);
                Matter.Body.setAngularVelocity(wheelA, wheelA.angularVelocity - torque);
                isDriving = true;
            }

            // Air Control (Rotational force)
            const isWheelAOnGround = Matter.Query.collides(wheelA, terrainSegments).length > 0;
            const isWheelBOnGround = Matter.Query.collides(wheelB, terrainSegments).length > 0;
            const inAir = !isWheelAOnGround && !isWheelBOnGround;

            if (inAir) {
                const airTorque = 0.03;
                if (keysPressed.current['ArrowRight'] || keysPressed.current['d']) {
                    Matter.Body.setAngularVelocity(chassis, chassis.angularVelocity + airTorque);
                }
                if (keysPressed.current['ArrowLeft'] || keysPressed.current['a']) {
                    Matter.Body.setAngularVelocity(chassis, chassis.angularVelocity - airTorque);
                }
            }

            if (frame % 5 === 0) {
                setStats(s => {
                    const newFuel = Math.max(0, s.fuel - (isDriving ? 0.22 : 0.06));
                    if (newFuel <= 0) {
                        setGameState('GAMEOVER');
                        setGameOverReason('Out of Fuel!');
                    }
                    return { ...s, fuel: newFuel };
                });
            }

            const upright = Math.abs(chassis.angle) < Math.PI / 1.8;
            if (!upright) {
                gameData.current.flipTimer++;
                if (gameData.current.flipTimer > 100) {
                    setGameState('GAMEOVER');
                    setGameOverReason('Driver Flipped!');
                }
            } else {
                gameData.current.flipTimer = 0;
            }

            const camX = chassis.position.x - CANVAS_WIDTH / 4;
            const camY = chassis.position.y - CANVAS_HEIGHT * 0.6;

            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.fillStyle = '#0f0f1b';
            ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
            
            // Particles update & draw
            ctx.save();
            ctx.translate(-camX, -camY);
            gameData.current.particles = gameData.current.particles.filter(p => {
                p.x += p.vx;
                p.y += p.vy;
                p.life -= 0.02;
                if (p.life > 0) {
                    ctx.fillStyle = p.color;
                    ctx.globalAlpha = p.life;
                    ctx.beginPath();
                    ctx.arc(p.x, p.y, (1 - p.life) * 10, 0, Math.PI * 2);
                    ctx.fill();
                    return true;
                }
                return false;
            });
            ctx.globalAlpha = 1;
            ctx.restore();

            ctx.save();
            ctx.translate(-camX, -camY);

            terrainSegments.forEach((seg) => {
                ctx.save();
                ctx.translate(seg.position.x, seg.position.y);
                ctx.rotate(seg.angle);
                const grad = ctx.createLinearGradient(0, -20, 0, 150);
                grad.addColorStop(0, '#4ecca3');
                grad.addColorStop(0.1, '#45b293');
                grad.addColorStop(1, '#1a1a2e');
                ctx.fillStyle = grad;
                ctx.fillRect(-segmentWidth/2 - 2, -20, segmentWidth + 5, 250);
                ctx.restore();
            });

            gameData.current.coins.forEach(coin => {
                if (!coin.collected) {
                    ctx.fillStyle = '#ffd700';
                    ctx.beginPath(); ctx.arc(coin.x, coin.y, 10, 0, Math.PI * 2); ctx.fill();
                    ctx.fillStyle = '#b8860b'; ctx.textAlign = 'center'; ctx.font = 'bold 14px Arial';
                    ctx.fillText('$', coin.x, coin.y + 5);
                }
            });

            gameData.current.fuelPacks.forEach(fuel => {
                if (!fuel.collected) {
                    ctx.fillStyle = '#e94560'; ctx.fillRect(fuel.x - 12, fuel.y - 15, 24, 30);
                    ctx.fillStyle = 'white'; ctx.font = 'bold 10px Arial'; ctx.textAlign = 'center';
                    ctx.fillText('GAS', fuel.x, fuel.y + 4);
                    ctx.strokeStyle = 'white'; ctx.lineWidth = 2; ctx.strokeRect(fuel.x - 12, fuel.y - 15, 24, 30);
                }
            });

            ctx.save();
            ctx.translate(chassis.position.x, chassis.position.y);
            ctx.rotate(chassis.angle);
            ctx.fillStyle = '#e94560';
            ctx.beginPath(); ctx.roundRect(-chassisWidth/2, -chassisHeight/2, chassisWidth, chassisHeight, 8); ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,0.2)';
            ctx.beginPath(); ctx.moveTo(-10, -chassisHeight/2); ctx.lineTo(25, -chassisHeight/2); ctx.lineTo(15, -chassisHeight/2-18); ctx.lineTo(-15, -chassisHeight/2-18); ctx.closePath(); ctx.fill();
            ctx.restore();

            [wheelA, wheelB].forEach(wheel => {
                ctx.save();
                ctx.translate(wheel.position.x, wheel.position.y);
                ctx.rotate(wheel.angle);
                ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(0, 0, wheelRadius, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = '#444'; ctx.beginPath(); ctx.arc(0, 0, wheelRadius * 0.6, 0, Math.PI * 2); ctx.fill();
                ctx.strokeStyle = '#222'; ctx.lineWidth = 3;
                for(let i=0; i<4; i++) {
                    ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(wheelRadius * 0.6, 0); ctx.rotate(Math.PI/2); ctx.stroke();
                }
                ctx.restore();
            });

            ctx.restore();

            if (chassis.position.x > lastX - CANVAS_WIDTH * 2) generateTerrain(lastX, 50);

            if (frame % 10 === 0) {
                setStats(prev => ({
                    ...prev,
                    distance: Math.max(prev.distance, Math.floor(chassis.position.x / 100))
                }));
            }

            requestRef.current = requestAnimationFrame(update);
        };

        requestRef.current = requestAnimationFrame(update);

        return () => {
            if (requestRef.current) cancelAnimationFrame(requestRef.current);
            window.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('keyup', handleKeyUp);
            Matter.Events.off(engine);
            Matter.Engine.clear(engine);
        };
    }, [gameState]);

    useEffect(() => {
        if (gameState === 'PLAYING') return initGame();
    }, [gameState, initGame]);

    useEffect(() => {
        const saved = localStorage.getItem('hillclimb_best');
        if (saved) setStats(s => ({ ...s, bestDistance: parseInt(saved) }));
    }, []);

    useEffect(() => {
        if (stats.distance > stats.bestDistance) {
            setStats(s => ({ ...s, bestDistance: stats.distance }));
            localStorage.setItem('hillclimb_best', stats.distance.toString());
        }
    }, [stats.distance, stats.bestDistance]);

    return (
        <div style={{ width: '100vw', height: '100vh', overflow: 'hidden', background: '#0f0f1b', position: 'relative', touchAction: 'none' }}>
            <canvas ref={canvasRef} />
            
            {gameState === 'PLAYING' && (
                <div style={{ position: 'absolute', top: '20px', left: '25px', color: '#fff', fontFamily: 'system-ui, sans-serif' }}>
                    <div style={{ fontSize: '40px', fontWeight: '900', letterSpacing: '-1px' }}>{stats.distance} <span style={{fontSize: '18px', opacity: 0.5}}>m</span></div>
                    <div style={{ fontSize: '13px', opacity: 0.6, fontWeight: 'bold' }}>BEST: {stats.bestDistance}m</div>
                    <div style={{ marginTop: '25px' }}>
                        <div style={{ fontSize: '11px', fontWeight: '900', marginBottom: '5px', opacity: 0.8 }}>FUEL STATUS</div>
                        <div style={{ width: '220px', height: '16px', background: 'rgba(255,255,255,0.05)', borderRadius: '10px', padding: '3px', border: '1px solid rgba(255,255,255,0.1)' }}>
                            <div style={{ width: `${stats.fuel}%`, height: '100%', borderRadius: '8px', background: stats.fuel > 30 ? 'linear-gradient(90deg, #4ecca3, #45b293)' : 'linear-gradient(90deg, #e94560, #ff4d4d)', transition: 'width 0.1s linear' }} />
                        </div>
                    </div>
                    <div style={{ marginTop: '20px', color: '#ffd700', fontSize: '24px', fontWeight: '900' }}>
                        <span style={{opacity: 0.5, fontSize: '16px', marginRight: '5px'}}>$</span>{stats.coins}
                    </div>
                </div>
            )}

            {gameState === 'START' && (
                <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', background: 'rgba(15, 15, 27, 0.85)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'white', backdropFilter: 'blur(12px)' }}>
                    <h1 style={{ fontSize: '80px', fontWeight: '950', margin: 0, letterSpacing: '-4px', fontStyle: 'italic', textShadow: '0 0 30px rgba(233, 69, 96, 0.5)' }}>
                        HILL <span style={{ color: '#e94560' }}>CLIMB</span>
                    </h1>
                    <p style={{ opacity: 0.5, fontSize: '20px', marginBottom: '50px', fontWeight: '300' }}>Infinite Physics-Based Racing Odyssey</p>
                    <button onClick={() => setGameState('PLAYING')} style={{ padding: '22px 70px', borderRadius: '60px', border: 'none', background: '#e94560', color: 'white', fontSize: '26px', fontWeight: '900', cursor: 'pointer', boxShadow: '0 15px 35px rgba(233, 69, 96, 0.4)', transition: 'all 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275)' }} onMouseEnter={(e) => e.currentTarget.style.transform = 'scale(1.1) rotate(-1deg)'} onMouseLeave={(e) => e.currentTarget.style.transform = 'scale(1)'}>
                        DRIVE NOW
                    </button>
                    <div style={{ marginTop: '60px', display: 'flex', gap: '40px', opacity: 0.6 }}>
                        <div style={{ textAlign: 'center' }}><div style={{ fontSize: '10px', fontWeight: '900' }}>CONTROL</div><div style={{ fontWeight: 'bold' }}>ARROWS / WASD</div></div>
                        <div style={{ textAlign: 'center' }}><div style={{ fontSize: '10px', fontWeight: '900' }}>OBJECTIVE</div><div style={{ fontWeight: 'bold' }}>GO DISTANCE</div></div>
                    </div>
                </div>
            )}

            {gameState === 'GAMEOVER' && (
                <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', background: 'rgba(233, 69, 96, 0.15)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'white', backdropFilter: 'blur(20px)' }}>
                    <h2 style={{ fontSize: '60px', fontWeight: '900', margin: 0, color: '#ff4d4d' }}>RACE ENDED</h2>
                    <p style={{ fontSize: '28px', color: '#ffd700', fontWeight: 'bold', margin: '10px 0 40px' }}>{gameOverReason}</p>
                    <div style={{ display: 'flex', gap: '40px', marginBottom: '50px' }}>
                        <div style={{ textAlign: 'center' }}><div style={{ fontSize: '14px', opacity: 0.6 }}>DISTANCE</div><div style={{ fontSize: '50px', fontWeight: '900' }}>{stats.distance}m</div></div>
                        <div style={{ textAlign: 'center' }}><div style={{ fontSize: '14px', opacity: 0.6 }}>COINS</div><div style={{ fontSize: '50px', fontWeight: '900', color: '#ffd700' }}>{stats.coins}</div></div>
                    </div>
                    {stats.distance >= stats.bestDistance && stats.distance > 0 && <div style={{ color: '#4ecca3', fontWeight: '900', marginBottom: '30px', fontSize: '20px' }}>NEW RECORD! 🏆</div>}
                    <button onClick={() => setGameState('PLAYING')} style={{ padding: '18px 50px', borderRadius: '50px', border: '3px solid white', background: 'transparent', color: 'white', fontSize: '22px', fontWeight: '900', cursor: 'pointer', transition: 'all 0.2s' }} onMouseEnter={(e) => { e.currentTarget.style.background = 'white'; e.currentTarget.style.color = '#e94560'; }} onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'white'; }}>
                        RESTART
                    </button>
                </div>
            )}
        </div>
    );
};

export default Game;
