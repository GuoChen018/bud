import { useEffect, useRef, useState } from 'react';
import './LiquidGlass.css';

interface LiquidGlassProps {
  radius?: number;
  className?: string;
  children: React.ReactNode;
}

export default function LiquidGlass({ radius = 24, className = '', children }: LiquidGlassProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const shaderProgramRef = useRef<WebGLProgram | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const [brightness, setBrightness] = useState(1);
  const [textColor, setTextColor] = useState<'light' | 'dark'>('light');
  const lightPosRef = useRef<{ x: number; y: number }>({ x: 0.5, y: 0.5 });

  // WebGL shader code
  const vertexShaderSource = `
    attribute vec2 a_position;
    varying vec2 v_uv;
    void main() {
      gl_Position = vec4(a_position, 0.0, 1.0);
      v_uv = (a_position + 1.0) * 0.5;
      v_uv.y = 1.0 - v_uv.y;
    }
  `;

  const fragmentShaderSource = `
    precision mediump float;
    uniform vec2 u_resolution;
    uniform vec2 u_lightPos;
    uniform float u_radius;
    varying vec2 v_uv;

    float sdRoundRect(vec2 p, vec2 size, float r) {
      vec2 d = abs(p) - (size - vec2(r));
      return length(max(d, vec2(0.0))) + min(max(d.x, d.y), 0.0) - r;
    }

    void main() {
      vec2 uv = v_uv;
      vec2 size = vec2(1.0, 1.0);
      float r = u_radius / u_resolution.x;
      
      vec2 p = uv - vec2(0.5);
      float dist = sdRoundRect(p, size * 0.5, r);
      
      float eps = 0.002;
      float dx = sdRoundRect(p + vec2(eps, 0.0), size * 0.5, r) - dist;
      float dy = sdRoundRect(p + vec2(0.0, eps), size * 0.5, r) - dist;
      vec3 normal = normalize(vec3(dx / eps, dy / eps, 1.0));
      
      vec2 lightUV = u_lightPos;
      vec3 lightDir = normalize(vec3(lightUV - uv, 1.0));
      float spec = pow(max(dot(normal, lightDir), 0.0), 12.0);
      
      // Make highlight more visible
      gl_FragColor = vec4(vec3(spec * 0.8), 1.0);
    }
  `;

  // Initialize WebGL
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const gl = canvas.getContext('webgl');
    if (!gl) {
      console.warn('WebGL not supported, falling back to CSS-only effect');
      return;
    }

    // Create shader
    function createShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.error('Shader compile error:', gl.getShaderInfoLog(shader));
        gl.deleteShader(shader);
        return null;
      }
      return shader;
    }

    const vertexShader = createShader(gl, gl.VERTEX_SHADER, vertexShaderSource);
    const fragmentShader = createShader(gl, gl.FRAGMENT_SHADER, fragmentShaderSource);
    if (!vertexShader || !fragmentShader) return;

    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error('Program link error:', gl.getProgramInfoLog(program));
      return;
    }

    shaderProgramRef.current = program;

    // Setup geometry (full-screen quad)
    const positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -1, -1,  1, -1,  -1, 1,
      -1, 1,   1, -1,   1, 1
    ]), gl.STATIC_DRAW);

    const positionLocation = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(positionLocation);
    gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);

    // Resize handler
    const resize = () => {
      const rect = container.getBoundingClientRect();
      canvas.width = rect.width;
      canvas.height = rect.height;
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);

    // Animation loop
    const animate = () => {
      if (!shaderProgramRef.current) return;
      
      gl.useProgram(shaderProgramRef.current);
      
      const resolutionLocation = gl.getUniformLocation(shaderProgramRef.current, 'u_resolution');
      const lightPosLocation = gl.getUniformLocation(shaderProgramRef.current, 'u_lightPos');
      const radiusLocation = gl.getUniformLocation(shaderProgramRef.current, 'u_radius');
      
      gl.uniform2f(resolutionLocation, canvas.width, canvas.height);
      gl.uniform2f(lightPosLocation, lightPosRef.current.x, lightPosRef.current.y);
      gl.uniform1f(radiusLocation, radius);
      
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      
      animationFrameRef.current = requestAnimationFrame(animate);
    };

    animate();

    // Mouse/touch tracking
    const updateLightPos = (e: MouseEvent | TouchEvent) => {
      const rect = container.getBoundingClientRect();
      const x = e instanceof MouseEvent ? e.clientX : e.touches[0].clientX;
      const y = e instanceof MouseEvent ? e.clientY : e.touches[0].clientY;
      lightPosRef.current = {
        x: (x - rect.left) / rect.width,
        y: (y - rect.top) / rect.height,
      };
    };

    container.addEventListener('mousemove', updateLightPos);
    container.addEventListener('touchmove', updateLightPos);

    // Subtle idle animation
    let idleTime = 0;
    const idleAnimation = () => {
      idleTime += 0.01;
      lightPosRef.current = {
        x: 0.5 + Math.sin(idleTime) * 0.1,
        y: 0.5 + Math.cos(idleTime * 0.7) * 0.1,
      };
    };
    const idleInterval = setInterval(idleAnimation, 50);

    return () => {
      resizeObserver.disconnect();
      container.removeEventListener('mousemove', updateLightPos);
      container.removeEventListener('touchmove', updateLightPos);
      clearInterval(idleInterval);
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [radius]);

  // Adaptive contrast - sample background luminance
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let updateTimeout: NodeJS.Timeout | null = null;
    
    const updateBrightness = () => {
      // Debounce brightness updates to prevent jank during text input
      if (updateTimeout) {
        clearTimeout(updateTimeout);
      }
      
      updateTimeout = setTimeout(() => {
        // Sample the element behind the glass by checking parent backgrounds
        let element: HTMLElement | null = container.parentElement;
        let bgColor: string | null = null;
        
        // Walk up the DOM tree to find a background color
        while (element && !bgColor) {
          const computedStyle = window.getComputedStyle(element);
          bgColor = computedStyle.backgroundColor;
          
          // Skip transparent backgrounds
          if (bgColor === 'rgba(0, 0, 0, 0)' || bgColor === 'transparent') {
            element = element.parentElement;
            continue;
          }
          
          // Parse RGB from computed style
          const rgbMatch = bgColor.match(/\d+/g);
          if (rgbMatch && rgbMatch.length >= 3) {
            const r = parseInt(rgbMatch[0]);
            const g = parseInt(rgbMatch[1]);
            const b = parseInt(rgbMatch[2]);
            
            // Calculate relative luminance
            const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
            
            // Adjust brightness based on background
            // Dark backgrounds (< 0.5) → brighten (1.1) and use light text
            // Light backgrounds (>= 0.5) → slightly darken (0.9) and use dark text
            const newBrightness = luminance < 0.5 ? 1.1 : 0.9;
            const newTextColor = luminance < 0.5 ? 'light' : 'dark';
            setBrightness(newBrightness);
            setTextColor(newTextColor);
            return;
          }
          
          element = element.parentElement;
        }
        
        // Default: assume dark background (common for overlays)
        setBrightness(1.1);
        setTextColor('light');
      }, 100); // Debounce brightness updates
    };

    updateBrightness();
    
    // Only observe container's parent tree, not entire document
    // This prevents triggering on text input changes
    const parentElement = container.parentElement;
    if (parentElement) {
      const observer = new MutationObserver((mutations) => {
        // Only update if style/class changes on parent elements (not text content)
        const hasRelevantChange = mutations.some(mutation => 
          mutation.type === 'attributes' && 
          (mutation.attributeName === 'style' || mutation.attributeName === 'class')
        );
        if (hasRelevantChange) {
          updateBrightness();
        }
      });
      
      // Only observe parent element, not entire subtree
      observer.observe(parentElement, {
        attributes: true,
        attributeFilter: ['style', 'class'],
        childList: false, // Don't watch for child changes (text input)
        subtree: false, // Don't watch subtree
      });
      
      window.addEventListener('scroll', updateBrightness, { passive: true });
      window.addEventListener('resize', updateBrightness, { passive: true });
      
      return () => {
        observer.disconnect();
        window.removeEventListener('scroll', updateBrightness);
        window.removeEventListener('resize', updateBrightness);
        if (updateTimeout) {
          clearTimeout(updateTimeout);
        }
      };
    }
  }, []);

  return (
    <div
      ref={containerRef}
      className={`liquid-glass ${className}`}
      style={{
        '--radius': `${radius}px`,
        '--brightness': brightness.toString(),
      } as React.CSSProperties}
      data-text-color={textColor}
    >
      {/* Layer A: Backdrop blur */}
      <div className="liquid-glass-blur" />
      
      {/* Layer B: Structure gradient */}
      <div className="liquid-glass-gradient" />
      
      {/* Layer C: WebGL specular highlight */}
      <canvas
        ref={canvasRef}
        className="liquid-glass-shader"
        style={{ mixBlendMode: 'lighten' }}
      />
      
      {/* Layer D: Adaptive contrast buffer */}
      <div className="liquid-glass-contrast" />
      
      {/* Inner glow */}
      <div className="liquid-glass-glow" />
      
      {/* Layer E: Content */}
      <div className="liquid-glass-content">
        {children}
      </div>
    </div>
  );
}

