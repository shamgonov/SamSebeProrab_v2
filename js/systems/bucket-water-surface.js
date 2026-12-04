/* Horizontal section of an approximate bucket cavity.
   Pure geometry; local vertices, no renderer or content mutation. */
(function(root) {
"use strict";
var BOTTOM=-0.145, TOP=0.15, RB=0.13, RT=0.16;
var SEGMENTS=20;

function section(nx,ny,nz,level) {
    if(![nx,ny,nz,level].every(Number.isFinite)) {
        throw new Error("Finite plane required");
    }
    var length=Math.hypot(nx,ny,nz);
    if(!(length>0)) throw new Error("Zero plane normal");

    // Normalize both sides of the plane equation.
    nx/=length; ny/=length; nz/=length; level/=length;
    var lower=[],upper=[],points=[];

    for(var i=0;i<SEGMENTS;i++) {
        var a=2*Math.PI*i/SEGMENTS;
        var x=Math.cos(a),z=Math.sin(a);
        lower.push({x:RB*x,y:BOTTOM,z:RB*z});
        upper.push({x:RT*x,y:TOP,z:RT*z});
    }

    function add(p) {
        for(var j=0;j<points.length;j++) {
            var q=points[j];
            if(Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z)<1e-10) return;
        }
        points.push(p);
    }

    function edge(a,b) {
        var da=nx*a.x+ny*a.y+nz*a.z-level;
        var db=nx*b.x+ny*b.y+nz*b.z-level;
        if(Math.abs(da)<1e-12) add({x:a.x,y:a.y,z:a.z});
        if(Math.abs(db)<1e-12) add({x:b.x,y:b.y,z:b.z});

        if((da<0 && db>0)||(da>0 && db<0)) {
            var t=da/(da-db);
            add({
                x:a.x+(b.x-a.x)*t,
                y:a.y+(b.y-a.y)*t,
                z:a.z+(b.z-a.z)*t
            });
        }
    }

    for(var k=0;k<SEGMENTS;k++) {
        var next=(k+1)%SEGMENTS;
        edge(lower[k],lower[next]);
        edge(upper[k],upper[next]);
        edge(lower[k],upper[k]);
    }
    if(points.length<3) return [];

    var center={x:0,y:0,z:0};
    points.forEach(function(p) {
        center.x+=p.x/points.length;
        center.y+=p.y/points.length;
        center.z+=p.z/points.length;
    });

    // Build an orthonormal basis within the section plane.
    var ax=Math.abs(ny)<0.9 ? 0 : 1;
    var ay=Math.abs(ny)<0.9 ? 1 : 0;
    var ux=ay*nz,uy=-ax*nz,uz=ax*ny-ay*nx;
    var ul=Math.hypot(ux,uy,uz);
    ux/=ul; uy/=ul; uz/=ul;
    var vx=ny*uz-nz*uy;
    var vy=nz*ux-nx*uz;
    var vz=nx*uy-ny*ux;

    points.sort(function(a,b) {
        function angle(p) {
            var x=p.x-center.x,y=p.y-center.y,z=p.z-center.z;
            return Math.atan2(x*vx+y*vy+z*vz,x*ux+y*uy+z*uz);
        }
        return angle(a)-angle(b);
    });
    return points;
}

root.BucketWaterSurface=Object.freeze({section:section});
})(typeof window!=="undefined"?window:globalThis);
