import React, {
    useRef,
    useEffect,
    forwardRef,
    useImperativeHandle,
    useState
} from 'react';
import { useThree, Canvas, extend } from '@react-three/fiber';
import { Vector3, DoubleSide } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import PropType from 'prop-types';
import classNames from 'classnames';
import { LEGACY_LIGHT_SCALE } from '../../../../lib/threejs/legacy-look';
import styles from './styles.styl';
import SvgIcon from '../../../components/SvgIcon';

extend({ OrbitControls });

const Controls = forwardRef(({ onReady }, ref) => {
    const { camera, gl, setSize, invalidate } = useThree();
    const controls = useRef();
    const [directionalLightPosition, setDirectionalLightPosition] = useState([0, 0, 0]);
    useImperativeHandle(ref, () => ({
        toTopFrontRight: (radius) => {
            if (camera && controls.current) {
                // adjust camera position based on the boundingSphere of geometry
                camera.position.z = radius / Math.sin(camera.fov / 2 / 180 * Math.PI);
                camera.position.x = camera.position.z * Math.sin(Math.PI / 9); // rotate 20 degree
                camera.position.y = camera.position.z * Math.sin(Math.PI / 9);
                controls.current.target.copy(new Vector3(0, 0, 0));
                controls.current.update();
            }
        }
    }));
    useEffect(() => {
        const handler = () => {
            const position = camera.position.clone().multiplyScalar(-1);
            setDirectionalLightPosition([position.x, position.y, position.z]);
            invalidate();
        };
        const currentControls = controls.current;
        currentControls && currentControls.addEventListener('change', handler);
        return () => {
            currentControls && currentControls.removeEventListener('change', handler);
        };
    }, [camera, invalidate]);

    useEffect(() => {
        const containerWidth = 696;
        const containerHeight = 509;
        camera.aspect = containerWidth / containerHeight;
        camera.fov = 45;
        camera.near = 0.1;
        camera.far = 10000;
        camera.updateProjectionMatrix();
        invalidate();
        // setSize(containerWidth, containerHeight);
    }, [setSize, camera, gl, invalidate]);

    // the scene mounts after the canvas was created, so the camera is placed once the controls exist
    useEffect(() => {
        onReady();
        // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only
    }, []);

    return (
        <>
            {/* eslint-disable */}
            <orbitControls args={[camera, gl.domElement]} ref={controls} />
            {/* eslint-disable */}
            <hemisphereLight args={[0xdddddd, 0x666666, LEGACY_LIGHT_SCALE]} position={[0, -1000, 0]} />
            {/* eslint-disable */}
            <directionalLight args={[0x666666, 0.4 * LEGACY_LIGHT_SCALE]} position={directionalLightPosition} />
        </>
    );
});

Controls.propTypes = {
    onReady: PropType.func.isRequired
};

const ModelViewer = React.memo(({ geometry }) => {
    const controlsRef = useRef();
    function toTopFrontRight() {
        if (controlsRef.current && geometry) {
            geometry.computeBoundingSphere();
            const radius = geometry.boundingSphere.radius;
            controlsRef.current.toTopFrontRight(radius);
        }
    }
    useEffect(() => {
        toTopFrontRight();
    }, [geometry]);
    return (
        <div style={{ width: '696px', height: '509px' }}>
            {/* layout size, as the modal mounts this mid zoom-in and the transformed size would stick */}
            {geometry && (
                <Canvas frameloop="demand" legacy resize={{ offsetSize: true }}>
                    <Controls ref={controlsRef} onReady={toTopFrontRight} />
                    <group rotation={[-Math.PI / 2, 0, 0]}>
                        <mesh position={[0, 0, 0]}>
                            {geometry ? <primitive object={geometry} attach="geometry" /> : null}
                            <meshPhongMaterial color={0xffffff} shininess={10} side={DoubleSide} />
                        </mesh>
                    </group>
                </Canvas>
            )}
            <div className={classNames(styles['view-controls'])}>
                <SvgIcon
                    name="ViewIsometric"
                    hoversize={14}
                    size={20}
                    onClick={toTopFrontRight}
                />
            </div>
        </div>
    );
});
ModelViewer.propTypes = {
    geometry: PropType.object
};

export default ModelViewer;
