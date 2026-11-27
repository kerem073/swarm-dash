import { MissionProvider } from './state/mission';
import TopBar from './components/TopBar';
import LeftPanel from './components/LeftPanel';
import RightPanel from './components/RightPanel';
import MapView from './components/MapView';
import Tour from './components/Tour';
import Intro from './components/Intro';

export default function App() {
  return (
    <MissionProvider>
      <div className="app">
        <TopBar />
        <div className="main">
          <LeftPanel />
          <MapView />
          <RightPanel />
        </div>
      </div>
      <Tour />
      <Intro />
    </MissionProvider>
  );
}
