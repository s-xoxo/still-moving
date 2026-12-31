# Still Moving — 당신은 지금도 움직이고 있다

> "당신은 가만히 앉아 있지만, 우주에서는 가만히 있지 않습니다."

페이지를 여는 순간부터 네 가지 기준계에서 당신이 우주 공간을 얼마나 이동했는지 실시간으로 계산하고, Three.js로 각 기준계의 움직임을 3D로 보여 줍니다.

| 기준계 | 속도 | 계산 방식 |
| --- | --- | --- |
| 지구 자전 (자전축 기준) | 약 0.465 km/s (적도) | 적도 반지름 × 항성일 각속도 × cos(위도) |
| 지구 공전 (태양 기준) | 약 29.8 km/s | JPL 케플러 궤도 요소로 오늘 날짜의 순간 속도(vis-viva) 계산 |
| 은하 공전 (은하 중심 기준) | 약 220~240 km/s (채택 230) | R₀ = 8.2 kpc, 주기 약 2.2억 년 |
| CMB 정지계 기준 | 약 370 km/s | Planck 2018 쌍극자 369.82 km/s, l 264.0°, b 48.3° |

네 거리는 서로 다른 기준계에서 잰 값이므로 **합산하지 않습니다.** 절대적인 정지 좌표계는 없습니다.

## 실행

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # 타입 검사 + 프로덕션 번들 (dist/)
npm test           # 물리 계산 단위 테스트 (vitest)
```

## 배포

```bash
# Docker (nginx가 5871 포트로 정적 서빙)
docker build -t still-moving .
docker run -d --name still-moving -p 5871:5871 --restart unless-stopped still-moving

# 또는
docker compose up -d --build
```

pm2를 쓴다면 빌드 후 `pm2 serve dist 5871 --name still-moving --spa`.

## 조작

- 하단 카드 클릭 또는 키보드 `1`~`4`: 기준계 전환
- **지구 시점 / 태양계 시점** 버튼 또는 `F`: 카메라가 움직이는 천체에 올라타 진행 방향을 바라봅니다. 드래그로 주위를 둘러볼 수 있고, 천체와 함께 계속 이동합니다.
- **시간 배속**: 자동(궤적이 보이도록 뷰마다 10의 거듭제곱 선택) / 실시간 / ×10³ / ×10⁵ / ×10⁶ / ×10¹³. 배속은 화면 속 움직임에만 적용되며 카드의 수치는 항상 실시간입니다.
- 드래그 / 휠: 카메라 회전·줌, `R` 또는 "카메라 초기화" 버튼으로 복귀
- 위도·경도 입력 또는 "내 위치 사용": 자전 속도와 관측자 위치 반영 (기본값은 적도 0°)
- URL 파라미터 `?view=rotation|orbit|galaxy|cmb&follow=1` 로 초기 뷰를 지정할 수 있습니다.

## 시각화 메모

- **지구 자전**: 관성계에서 본 지구. 실제 항성일 속도로 회전하며, 햇빛 방향은 오늘 날짜의 태양 위치에서 계산합니다. 그리니치 자오선은 그리니치 평균항성시(GMST)에 맞춰 놓이므로 지금 어느 대륙이 낮이고 밤인지가 실제와 일치하고, 밤 면에는 도시 불빛이 켜집니다.
- **지구 공전**: 수성~화성의 위치를 JPL 근사 궤도 요소로 계산한 접속 시각의 실제 배치에서 배속 진행. 1 AU = 10 unit, 행성 크기는 비율이 아닙니다. 지구는 NASA Blue Marble 텍스처(낮 지표, 바다 반사, 구름층, 야간 불빛)를 쓰고, 다른 행성 표면(수성 크레이터, 금성 구름 띠, 화성 극관)과 태양 표면은 절차적으로 생성·애니메이션됩니다. 자전축 기울기와 자전 주기도 반영됩니다.
- **은하 공전**: 북은하극 위에서 본 은하수(절차적 생성). 태양계 위치에 CMB 쌍극자 방향 화살표를 함께 표시합니다.
- **우주배경복사**: 1 unit = 10,000 km의 **실제 비율**. 지구가 자기 지름 크기와 비교되는 속도로 CMB를 뚫고 나아가며, 하늘은 실제 쌍극자 방향(앞 청색, 뒤 적색)으로 물들어 있습니다.

실제 이동 거리는 궤도 전체에 비해 극히 짧아 그대로 그리면 보이지 않습니다. 그래서 화면에는 **배속된 장면 시계**(접속 시각에서 출발해 배속만큼 빠르게 흐르는 시계)를 사용하고, 궤적은 그 시계로 지나온 경로를 그립니다. 적용된 배속은 화면 우측 상단에 항상 표기하며, 자동 모드에서는 세션이 길어질수록 배속이 내려갑니다. CMB 뷰는 몇 분 안에 실시간(×1)에 도달합니다.

## 배경 하늘

배경은 실제 밤하늘입니다. HYG 카탈로그에서 6등급까지의 별 약 5,000개를 적경·적위·등급·색지수(B−V)와 함께 추려 `src/data/sky.json`에 담았고, 88개 IAU 별자리 선(Stellarium "modern" 세트)과 한글 이름, 1.6등급보다 밝은 별의 고유명, 은하 좌표로 그린 은하수 띠를 함께 그립니다. 뷰마다 좌표계가 다르므로(자전: 적도좌표, 공전: 황도좌표, CMB: 은하좌표) 별 위치를 각 좌표계로 회전해 배치합니다. `별자리` 버튼 또는 `C`로 선과 이름을 끄고 켤 수 있습니다.

추적 시점(`F`)에서는 카메라 오프셋을 천체의 진행 방향 기준으로 유지하므로, 지구가 궤도를 돌면 시선도 함께 돌아 황도 12궁이 차례로 앞을 지나갑니다.

데이터 재생성: `python scripts/build_sky.py hyg.csv index.json src/data/sky.json` (HYG v4.1 CSV와 Stellarium `skycultures/modern/index.json` 필요).

## 기술 스택

TypeScript · Three.js · Vite · Vitest. 런타임에 외부 API를 호출하지 않습니다(지구 텍스처는 `public/textures/`에 동봉, 다른 행성 텍스처는 절차적으로 생성, 별 데이터는 번들에 포함).

## 출처

- E. M. Standish, *Keplerian Elements for Approximate Positions of the Major Planets*, JPL (1800–2050 AD 유효)
- Planck Collaboration 2018, *Planck 2018 results. I.* — CMB 쌍극자
- 은하 회전 속도는 문헌값 범위(220~240 km/s) 중 230 km/s를 채택
- 별 데이터: [HYG Database v4.1](https://github.com/astronexus/HYG-Database) (David Nash, CC BY-SA 4.0)
- 별자리 선: [Stellarium](https://github.com/Stellarium/stellarium) modern sky culture (CC BY-SA 4.0)
- 지구 텍스처: NASA Blue Marble / Visible Earth (퍼블릭 도메인) 기반의 [three.js 예제 텍스처](https://github.com/mrdoob/three.js/tree/dev/examples/textures/planets) (`earth_atmos_2048`, `earth_clouds_1024`, `earth_lights_2048`, `earth_specular_2048`)
